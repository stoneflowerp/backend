const finance = require("../finances/service");
const { handler } = require("../finances/invoiceController");
const d = require("../finances/domain");
const { billableRelations, orderAmounts } = require("../finances/orderAmounts");
const db = finance.db;
async function orderFor(tenantId, orderId, include) {
  const order = await db.orderService.findFirst({
    where: { id: d.id(orderId), tenantId: d.id(tenantId) },
    include,
  });
  if (!order) d.fail("OS não encontrada", 404);
  return order;
}
exports.getOrderBilling = handler(async (req, res) => {
  const tenantId = d.id(req.user.tenantId);
  const order = await orderFor(tenantId, req.params.id, {
    client: true,
    ...billableRelations(tenantId),
  });
  const charges = orderAmounts(order);
  const { expenses, orderParts, ...orderDetails } = order;
  const [legacyInvoices, legacyPayments, canonical] = await Promise.all([
    db.orderInvoice.findMany({
      where: { orderId: order.id, order: { tenantId: req.user.tenantId } },
      orderBy: { issueDate: "desc" },
    }),
    db.orderPayment.findMany({
      where: { orderId: order.id, order: { tenantId: req.user.tenantId } },
      orderBy: { paidAt: "desc" },
    }),
    db.invoice.findMany({
      where: { orderServiceId: order.id, tenantId: req.user.tenantId },
      include: {
        payments: true,
        nfseDocuments: { where: { environment: 1, status: "AUTHORIZED" }, select: { number: true } },
      },
    }),
  ]);
  const active = canonical.filter(
    (i) => !["cancelada", "rascunho"].includes(i.status),
  );
  const invoices = [
    ...legacyInvoices,
    ...active.map((i) => ({
      id: i.id,
      amount: i.total,
      issueDate: i.createdAt,
      hasNf: i.nfeStatus === "autorizado" || i.nfseDocuments.length > 0,
      nfNumber: i.nfseDocuments[0]?.number ?? i.nfeNumber,
      source: "invoice",
    })),
  ];
  const payments = [...legacyPayments, ...active.flatMap((i) => i.payments)];
  const totalInvoiced = invoices.reduce((sum, i) => sum + d.cents(i.amount), 0),
    totalPaid = payments.reduce((sum, p) => sum + d.cents(p.amount), 0),
    balance = totalInvoiced - totalPaid;
  const summary = {
    totalInvoiced: totalInvoiced / 100,
    totalPaid: totalPaid / 100,
    balance: balance / 100,
    status: !invoices.length
      ? "nao_faturado"
      : balance === 0
        ? "quitado"
        : balance > 0
          ? "aberto"
          : "overpaid",
  };
  res.json({
    order: {
      ...orderDetails,
      client: order.client.name,
      finishedAt: order.closedAt,
      serviceTotal: charges.serviceTotal,
    },
    charges,
    invoices,
    payments,
    summary,
    totals: summary,
  });
});
exports.createOrderInvoice = handler(async (req, res) => {
  if (req.body.hasNf || req.body.nfNumber)
    d.fail(
      "Vinculação de nota fiscal externa exige conciliação; este lançamento cria somente uma fatura comercial.",
    );
  const invoice = await finance.create(req.user.tenantId, {
    orderServiceId: req.params.id,
    dueDate: req.body.dueDate,
    paymentMethod: "NAO_INFORMADO",
  }, { fromOrder: true });
  res.status(201).json({
    invoice: {
      ...invoice,
      amount: invoice.total,
      issueDate: invoice.createdAt,
    },
    message: "Fatura criada com sucesso",
  });
});
exports.createOrderPayment = handler(async (req, res) => {
  const tenantId = req.user.tenantId,
    orderId = d.id(req.params.id);
  await orderFor(tenantId, orderId);
  const canonical = await db.invoice.findFirst({
    where: { tenantId, orderServiceId: orderId, status: { not: "cancelada" } },
  });
  if (canonical) {
    return res
      .status(201)
      .json(await finance.pay(tenantId, canonical.id, req.body));
  }
  const amount = d.cents(req.body.amount);
  if (amount <= 0) d.fail("Valor deve ser positivo");
  const paidAt = d.receiptDate(req.body.paidAt);
  if (paidAt > new Date()) d.fail("Pagamento não pode ter data futura");
  const method = d.method(req.body.method);
  const result = await db.$transaction(async (tx) => {
    await finance.lockOrder(tx, tenantId, orderId);
    // Recheck after lock: canonical generation also locks the same OS.
    if (
      await tx.invoice.count({
        where: {
          tenantId,
          orderServiceId: orderId,
          status: { not: "cancelada" },
        },
      })
    )
      d.fail("Faturamento alterado. Atualize a página e tente novamente.", 409);
    const invoices = await tx.orderInvoice.findMany({
      where: { orderId, order: { tenantId } },
    });
    const payments = await tx.orderPayment.findMany({
      where: { orderId, order: { tenantId } },
    });
    const balance =
      invoices.reduce((s, i) => s + d.cents(i.amount), 0) -
      payments.reduce((s, p) => s + d.cents(p.amount), 0);
    if (amount > balance) d.fail("Pagamento maior que o saldo em aberto");
    const payment = await tx.orderPayment.create({
      data: {
        orderId,
        amount: amount / 100,
        paidAt,
        method,
        notes: req.body.notes || null,
        registeredBy: req.user.id,
      },
    });
    return {
      payment,
      newBalance: (balance - amount) / 100,
      message: "Recebimento registrado com sucesso",
    };
  });
  res.status(201).json(result);
});
