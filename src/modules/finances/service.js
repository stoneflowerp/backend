const { randomUUID } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const domain = require("./domain");
const { billableRelations, orderAmounts } = require("./orderAmounts");
const prisma = new PrismaClient();
const include = {
  payments: { orderBy: { paidAt: "desc" } },
  orderService: { include: { client: true } },
  nfseDocuments: { where: { environment: 1 }, select: { status: true } },
};
const scope = (tenantId) => ({
  tenantId: domain.id(tenantId),
  orderService: { tenantId: domain.id(tenantId) },
});
function createService(db = prisma) {
  async function list(tenantId) {
    const [current, oldInvoices, oldPayments] = await Promise.all([
      db.invoice.findMany({
        where: scope(tenantId),
        include,
        orderBy: { createdAt: "desc" },
      }),
      db.orderInvoice.findMany({
        where: { order: { tenantId: domain.id(tenantId) } },
        include: { order: { include: { client: true } } },
        orderBy: [{ issueDate: "asc" }, { id: "asc" }],
      }),
      db.orderPayment.findMany({
        where: { order: { tenantId: domain.id(tenantId) } },
        orderBy: [{ paidAt: "asc" }, { id: "asc" }],
      }),
    ]);
    // Old receipts are linked to the OS, not an invoice. Allocate FIFO for reporting only.
    const available = new Map();
    for (const p of oldPayments)
      available.set(
        p.orderId,
        (available.get(p.orderId) || 0) + domain.cents(p.amount),
      );
    const legacy = oldInvoices.map((i) => {
      const paid = Math.min(
        available.get(i.orderId) || 0,
        domain.cents(i.amount),
      );
      available.set(i.orderId, (available.get(i.orderId) || 0) - paid);
      const dates = oldPayments
        .filter((p) => p.orderId === i.orderId)
        .map((p) => p.paidAt);
      return {
        ...domain.view({
          ...i,
          id: -i.id,
          invoiceNumber: `LEG-${i.id}`,
          orderServiceId: i.orderId,
          orderService: i.order,
          total: i.amount,
          status: "emitida",
          payments: paid
            ? [{ amount: paid / 100, paidAt: dates[dates.length - 1] }]
            : [],
        }),
        legacy: true,
        paidAt: null,
      };
    });
    return [...current.map((i) => domain.view(i)), ...legacy];
  }
  async function get(tenantId, invoiceId, tx = db) {
    const invoice = await tx.invoice.findFirst({
      where: { id: domain.id(invoiceId), ...scope(tenantId) },
      include,
    });
    if (!invoice) domain.fail("Fatura não encontrada", 404);
    return domain.view(invoice);
  }
  async function lockOrder(tx, tenantId, orderId) {
    const rows =
      await tx.$queryRaw`SELECT id FROM order_services WHERE id = ${domain.id(orderId)} AND "tenantId" = ${domain.id(tenantId)} FOR UPDATE`;
    if (!rows.length) domain.fail("OS não encontrada", 404);
  }
  async function create(tenantId, input, { fromOrder = false, transaction } = {}) {
    const orderId = domain.id(input.orderServiceId);
    const write = async (tx) => {
      await lockOrder(tx, tenantId, orderId);
      const order = await tx.orderService.findFirst({
        where: { id: orderId, tenantId: domain.id(tenantId) },
        ...(fromOrder && { include: billableRelations(domain.id(tenantId)) }),
      });
      if (!order) domain.fail("OS não encontrada", 404);
      if (order.status === "CANCELED")
        domain.fail("Não é possível faturar uma OS cancelada");
      // Legacy entries must be reconciled before starting a second ledger for the same OS.
      if (
        (await tx.orderInvoice.count({ where: { orderId } })) ||
        (await tx.orderPayment.count({ where: { orderId } }))
      )
        domain.fail(
          "Esta OS possui lançamentos legados. Concilie-os antes de gerar uma nova fatura.",
          409,
        );
      if (
        await tx.invoice.count({
          where: { orderServiceId: orderId, status: { not: "cancelada" } },
        })
      )
        domain.fail("Já existe uma fatura ativa para esta OS", 409);
      const base = fromOrder
        ? orderAmounts(order)
        : { subtotal: input.subtotal, expensesTotal: input.expensesTotal ?? 0 };
      if (base.unpricedParts?.length)
        domain.fail(
          `Cadastre o preço de venda das peças consumidas: ${base.unpricedParts.map((part) => part.name).join(", ")}.`,
          409,
        );
      if (base.usageMismatch)
        domain.fail("Confira o consumo de peças em relação ao orçamento aprovado antes de faturar.", 409);
      if (base.agreedDiscount !== undefined && (Number(input.taxRate ?? 0) !== 0 || Number(input.discount ?? 0) !== 0))
        domain.fail("A fatura da OS deve respeitar os valores do orçamento aprovado.", 409);
      const amounts = domain.totals({
        ...base,
        expensesTotal: base.expensesTotal + (base.surcharge ?? 0),
        discount: base.agreedDiscount ?? input.discount,
        taxRate: input.taxRate,
      });
      const status = input.status ?? "emitida";
      if (!["rascunho", "emitida"].includes(status))
        domain.fail("Status inicial inválido");
      const invoice = await tx.invoice.create({
        data: {
          tenantId: domain.id(tenantId),
          orderServiceId: orderId,
          invoiceNumber: `FAT-${randomUUID()}`,
          ...amounts,
          status,
          paymentMethod: domain.method(input.paymentMethod),
          dueDate: domain.date(input.dueDate),
        },
        include,
      });
      return domain.view(invoice);
    };
    return transaction ? write(transaction) : db.$transaction(write);
  }
  async function pay(tenantId, invoiceId, input) {
    const amount = domain.cents(
      input.amountPaid ?? input.paidAmount ?? input.amount,
    );
    if (amount <= 0) domain.fail("Valor de pagamento deve ser positivo");
    const method = domain.method(input.paymentMethod ?? input.method);
    const paidAt = domain.receiptDate(input.paymentDate ?? input.paidAt);
    if (paidAt > new Date()) domain.fail("Pagamento não pode ter data futura");
    return db.$transaction(async (tx) => {
      // Every writer locks the same invoice before reading the ledger balance.
      const rows =
        await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${domain.id(invoiceId)} AND "tenantId" = ${domain.id(tenantId)} FOR UPDATE`;
      if (!rows.length) domain.fail("Fatura não encontrada", 404);
      const invoice = await get(tenantId, invoiceId, tx);
      if (["cancelada", "rascunho"].includes(invoice.status))
        domain.fail(
          "Emita a fatura antes de receber; faturas canceladas não aceitam pagamentos",
        );
      if (amount > domain.cents(invoice.remaining))
        domain.fail("Pagamento maior que o saldo em aberto");
      const payment = await tx.payment.create({
        data: {
          invoiceId: domain.id(invoiceId),
          amount: amount / 100,
          method,
          paidAt,
          notes: input.notes || null,
        },
      });
      await tx.invoice.update({
        where: { id: domain.id(invoiceId) },
        data: {
          status:
            amount === domain.cents(invoice.remaining)
              ? "paga"
              : "pago_parcial",
        },
      });
      return {
        success: true,
        invoice: await get(tenantId, invoiceId, tx),
        payment,
        message: "Pagamento registrado com sucesso",
      };
    });
  }
  async function transition(tenantId, invoiceId, status) {
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${domain.id(invoiceId)} AND "tenantId" = ${domain.id(tenantId)} FOR UPDATE`;
      const invoice = await get(tenantId, invoiceId, tx);
      if (
        status === "cancelada" &&
        (invoice.amountPaid > 0 || invoice.nfeStatus === "autorizado" ||
          invoice.nfseDocuments?.some(document => document.status !== "REJECTED"))
      )
        domain.fail(
          "Fatura com recebimentos ou documento fiscal autorizado exige conciliação antes de cancelar",
          409,
        );
      if (status === "emitida" && invoice.status !== "rascunho")
        domain.fail("Somente rascunhos podem ser emitidos");
      await tx.invoice.update({
        where: { id: domain.id(invoiceId) },
        data: { status },
      });
      return get(tenantId, invoiceId, tx);
    });
  }
  return { list, get, create, pay, transition, lockOrder, db };
}
module.exports = { ...createService(), createService, scope, include };
