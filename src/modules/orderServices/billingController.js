const finance = require("../finances/service");
const { handler } = require("../finances/invoiceController");
const d = require("../finances/domain");
exports.getOrdersBillingSummary = handler(async (req, res) => {
  const start = d.date(req.query.startDate),
    end = d.date(req.query.endDate);
  if (end) end.setUTCHours(23, 59, 59, 999);
  if (start && end && start > end) d.fail("Período inválido");
  const all = (await finance.list(req.user.tenantId)).filter(
    (i) => !["rascunho", "cancelada"].includes(i.status),
  );
  // Period is a cohort of issued invoices; balances include all receipts for that cohort.
  const invoices = all.filter(
    (i) =>
      (!start || new Date(i.createdAt) >= start) &&
      (!end || new Date(i.createdAt) <= end),
  );
  const byOrder = new Map();
  for (const i of invoices) {
    const row = byOrder.get(i.orderServiceId) || {
      orderId: i.orderServiceId,
      orderNumber: i.orderService?.number,
      client: i.client,
      invoiced: 0,
      paid: 0,
    };
    row.invoiced += d.cents(i.total);
    row.paid += d.cents(i.amountPaid);
    byOrder.set(i.orderServiceId, row);
  }
  const rows = [...byOrder.values()].map((r) => ({
    ...r,
    invoiced: r.invoiced / 100,
    paid: r.paid / 100,
    balance: (r.invoiced - r.paid) / 100,
  }));
  const totalInvoiced =
      invoices.reduce((sum, i) => sum + d.cents(i.total), 0) / 100,
    totalPaid =
      invoices.reduce((sum, i) => sum + d.cents(i.amountPaid), 0) / 100;
  res.json({
    period: {
      startDate: req.query.startDate || null,
      endDate: req.query.endDate || null,
    },
    summary: {
      totalInvoiced,
      totalPaid,
      balance: Math.round((totalInvoiced - totalPaid) * 100) / 100,
      invoiceCount: invoices.length,
      paymentCount: invoices.reduce((sum, i) => sum + i.payments.length, 0),
    },
    byOrder: rows,
  });
});
exports.getPendingBilling = handler(async (req, res) =>
  res.json(
    await finance.db.orderService.findMany({
      where: {
        tenantId: req.user.tenantId,
        status: "FINISHED",
        invoices: { none: { status: { not: "cancelada" } } },
        orderInvoices: { none: {} },
      },
    }),
  ),
);
