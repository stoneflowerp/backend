const { test } = require("node:test");
const assert = require("node:assert/strict");
const d = require("../src/modules/finances/domain");
const { createService } = require("../src/modules/finances/service");
const { summarize } = require("../src/modules/accounts-receivable/service");
test("money: finite amounts, exact cent accumulation, discounted tax base", () => {
  for (const value of ["", null, undefined, NaN, Infinity, -1, {}, true])
    assert.throws(() => d.cents(value));
  assert.equal(d.cents(0.1) + d.cents(0.2), 30);
  assert.deepEqual(
    d.totals({ subtotal: 100, expensesTotal: 20, discount: 20, taxRate: 10 }),
    {
      subtotal: 100,
      partsTotal: 0,
      expensesTotal: 20,
      discount: 20,
      taxRate: 10,
      taxAmount: 10,
      total: 110,
    },
  );
  assert.throws(() => d.totals({ subtotal: 10, discount: 11 }));
  assert.throws(() => d.date("2026-02-30"));
});
test("status and dates: due today stays payable; cancelled and drafts stay excluded", () => {
  const base = {
    total: 100,
    status: "emitida",
    dueDate: new Date("2026-11-06"),
    payments: [{ amount: 30, paidAt: new Date("2026-11-05") }],
  };
  const today = new Date("2026-11-06T23:59:00-03:00");
  assert.equal(d.view(base, today).status, "pago_parcial");
  assert.equal(
    d.view(base, new Date("2026-11-07T08:00:00-03:00")).status,
    "vencida",
  );
  const inv = d.view(base, today);
  const stats = summarize(
    [inv, { ...inv, status: "cancelada" }, { ...inv, status: "rascunho" }],
    today,
  );
  assert.equal(stats.amountPaid, 30);
  assert.equal(stats.amountUpcoming, 70);
  assert.equal(stats.totalCancelled, 1);
  assert.equal(stats.totalDraft, 1);
});
function fixture({
  status = "emitida",
  tenantId = 1,
  total = 100,
  failUpdate = false,
} = {}) {
  let state = {
    invoice: {
      id: 1,
      tenantId,
      orderServiceId: 1,
      status,
      total,
      createdAt: new Date(),
      orderService: { client: { name: "Cliente" } },
    },
    payments: [],
  };
  let queue = Promise.resolve();
  const tx = {
    $queryRaw: async (strings, ...values) =>
      state.invoice.id === values[0] && state.invoice.tenantId === values[1]
        ? [{ id: 1 }]
        : [],
    invoice: {
      findFirst: async ({ where }) =>
        where.id === 1 && where.tenantId === state.invoice.tenantId
          ? { ...state.invoice, payments: state.payments }
          : null,
      update: async ({ data }) => {
        if (failUpdate) throw Error("database failed");
        Object.assign(state.invoice, data);
        return state.invoice;
      },
    },
    payment: {
      create: async ({ data }) => {
        const p = { id: state.payments.length + 1, ...data };
        state.payments.push(p);
        return p;
      },
    },
  };
  const db = {
    ...tx,
    $transaction: (fn) => {
      const run = queue.then(async () => {
        const snapshot = structuredClone(state);
        try {
          return await fn(tx);
        } catch (e) {
          state = snapshot;
          throw e;
        }
      });
      queue = run.catch(() => {});
      return run;
    },
  };
  return { service: createService(db), state: () => state };
}
test("partial and full payment persist ledger, remaining and final paidAt", async () => {
  const f = fixture();
  let r = await f.service.pay(1, 1, {
    amountPaid: "30.10",
    paymentMethod: "PIX",
    notes: "Entrada",
  });
  assert.equal(r.invoice.amountPaid, 30.1);
  assert.equal(r.invoice.remaining, 69.9);
  assert.equal(r.invoice.status, "pago_parcial");
  assert.equal(r.payment.notes, "Entrada");
  r = await f.service.pay(1, 1, {
    paidAmount: 69.9,
    paymentMethod: "DINHEIRO",
  });
  assert.equal(r.invoice.amountPaid, 100);
  assert.equal(r.invoice.remaining, 0);
  assert.equal(r.invoice.status, "paga");
  assert.ok(r.invoice.paidAt);
  await assert.rejects(f.service.pay(1, 1, { amountPaid: 1 }));
});
test("cross-tenant, cancelled, draft, invalid and excess payments never write", async () => {
  for (const status of ["cancelada", "rascunho"]) {
    const f = fixture({ status });
    await assert.rejects(f.service.pay(1, 1, { amountPaid: 10 }));
    assert.equal(f.state().payments.length, 0);
  }
  const f = fixture();
  await assert.rejects(f.service.pay(2, 1, { amountPaid: 10 }), {
    status: 404,
  });
  for (const amountPaid of [0, -1, Infinity, "invalid", 101])
    await assert.rejects(f.service.pay(1, 1, { amountPaid }));
  await assert.rejects(
    f.service.pay(1, 1, { amountPaid: 10, paidAt: "2099-01-01" }),
  );
  assert.equal(f.state().payments.length, 0);
});
test("transaction rollback preserves ledger when invoice update fails", async () => {
  const f = fixture({ failUpdate: true });
  await assert.rejects(f.service.pay(1, 1, { amountPaid: 10 }));
  assert.equal(f.state().payments.length, 0);
});
test("serialized concurrent receipts cannot exceed outstanding balance", async () => {
  const f = fixture();
  const results = await Promise.allSettled([
    f.service.pay(1, 1, { amountPaid: 70 }),
    f.service.pay(1, 1, { amountPaid: 70 }),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(f.state().payments.length, 1);
});
test("all receipt APIs share the same handler and fake integrations fail explicitly", async () => {
  const controller = require("../src/modules/finances/invoiceController");
  assert.equal(
    require("../src/modules/accounts-receivable/controller").recordPayment,
    controller.recordPayment,
  );
  assert.equal(
    require("../src/modules/finances/controller").registerPayment,
    controller.recordPayment,
  );
  await assert.rejects(
    require("../src/modules/pix/service").validatePixPayment("x"),
    { status: 501 },
  );
  await assert.rejects(require("../src/modules/nfe/service").emitInvoice({}), {
    status: 501,
  });
});
test("creation uses submitted values and tenant; duplicate or legacy OS is blocked", async () => {
  let existing = 0,
    legacy = 0,
    captured;
  const db = {
    $queryRaw: async () => [{ id: 12 }],
    orderService: {
      findFirst: async () => ({
        id: 12,
        status: "FINISHED",
        serviceItems: [],
        expenses: [],
        billingValue: 250,
      }),
    },
    orderInvoice: { count: async () => legacy },
    orderPayment: { count: async () => 0 },
    invoice: {
      count: async () => existing,
      create: async ({ data }) => {
        captured = data;
        return { ...data, id: 1, payments: [] };
      },
    },
    $transaction: async (fn) => fn(db),
  };
  const svc = createService(db);
  const inv = await svc.create(7, {
    orderServiceId: 12,
    subtotal: 350,
    partsTotal: 900,
    discount: 50,
    taxRate: 10,
    dueDate: "2026-12-10",
    paymentMethod: "DINHEIRO",
  });
  assert.equal(inv.total, 330);
  assert.equal(inv.partsTotal, 0);
  assert.equal(captured.tenantId, 7);
  assert.equal(captured.paymentMethod, "DINHEIRO");
  assert.equal(inv.status, "emitida");
  assert.match(inv.invoiceNumber, /^FAT-/);
  existing = 1;
  await assert.rejects(svc.create(7, { orderServiceId: 12, subtotal: 350 }), {
    status: 409,
  });
  existing = 0;
  legacy = 1;
  await assert.rejects(svc.create(7, { orderServiceId: 12, subtotal: 350 }), {
    status: 409,
  });
});
test("billing from the order ignores the amount submitted by the client", async (t) => {
  const finance = require("../src/modules/finances/service");
  const { createOrderInvoice } = require("../src/modules/orderBilling/controller");
  const create = t.mock.method(finance, "create", async () => ({ total: 175 }));
  const response = {
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await createOrderInvoice({
    user: { tenantId: 7 },
    params: { id: "12" },
    body: { amount: 1, dueDate: "2026-12-10" },
  }, response);
  assert.deepEqual(create.mock.calls[0].arguments, [
    7,
    { orderServiceId: "12", dueDate: "2026-12-10", paymentMethod: "NAO_INFORMADO" },
    { fromOrder: true },
  ]);
  assert.equal(response.statusCode, 201);
  assert.equal(response.body.invoice.amount, 175);
});
test("OS invoices use itemized services, net consumed parts and approved expenses", async () => {
  let captured;
  const screen = { nome: "Tela", precoVenda: 39.95 };
  const returned = { nome: "Cabo", precoVenda: null };
  const order = {
    status: "FINISHED",
    billingValue: 250,
    serviceItems: [
      { quantity: 2, unitPrice: 30, totalPrice: null },
      { quantity: 1, service: { price: 25.1 }, unitPrice: null, totalPrice: null },
    ],
    orderParts: [
      { itemId: 1, quantidade: 3, item: screen },
      { itemId: 1, quantidade: -1, item: screen },
      { itemId: 2, quantidade: 1, item: returned },
      { itemId: 2, quantidade: -1, item: returned },
    ],
    expenses: [
      { amount: 10, approved: true },
      { amount: 500, approved: false },
    ],
  };
  const db = {
    $queryRaw: async () => [{ id: 1 }],
    orderService: {
      findFirst: async ({ include }) => {
        assert.equal(include.orderParts.where.item.tenantId, 1);
        return order;
      },
    },
    orderInvoice: { count: async () => 0 },
    orderPayment: { count: async () => 0 },
    invoice: {
      count: async () => 0,
      create: async ({ data }) => {
        captured = data;
        return { ...data, id: 1, payments: [] };
      },
    },
    $transaction: async (fn) => fn(db),
  };
  const service = createService(db);
  const input = { orderServiceId: 1, subtotal: 1, expensesTotal: 1, partsTotal: 1 };
  await service.create(1, input, { fromOrder: true });
  assert.equal(captured.subtotal, 85.1);
  assert.equal(captured.partsTotal, 79.9);
  assert.equal(captured.expensesTotal, 10);
  assert.equal(captured.taxRate, 0);
  assert.equal(captured.total, 175);

  order.serviceItems = [];
  await service.create(1, { ...input, discount: 9.9, taxRate: 10 }, { fromOrder: true });
  assert.equal(captured.subtotal, 250);
  assert.equal(captured.taxAmount, 33);
  assert.equal(captured.total, 363);

  order.orderParts.push({ itemId: 2, quantidade: 1, item: returned });
  captured = undefined;
  await assert.rejects(service.create(1, input, { fromOrder: true }), {
    status: 409, message: /Cadastre o preço de venda.*Cabo/,
  });
  assert.equal(captured, undefined);
  returned.precoVenda = 0;
  await service.create(1, input, { fromOrder: true });
  assert.equal(captured.total, 339.9);
});
test("reconciliation reports inconsistencies without inventing or changing receipts", () => {
  const rows = [
    { id: 1, orderServiceId: 1, total: 100, status: "paga", payments: [] },
  ];
  const before = JSON.stringify(rows);
  const result = require("../src/modules/finances/reconciliation").audit(
    rows,
    [{ orderId: 1, amount: 50 }],
    [{ orderId: 1, amount: 60 }],
  );
  assert.deepEqual(
    result.issues.map((i) => i.type),
    [
      "paid_without_receipts",
      "mixed_ledgers",
      "legacy_credit_or_unbilled_payment",
    ],
  );
  assert.equal(JSON.stringify(rows), before);
});
