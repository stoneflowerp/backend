// Read-only audit. Never creates receipts to match a previously incorrect status.
function audit(invoices, legacyInvoices, legacyPayments) {
  const issues = [];
  const byOrder = new Map();
  for (const inv of invoices) {
    const paid = inv.payments.reduce(
      (sum, p) => sum + Math.round(p.amount * 100),
      0,
    );
    const total = Math.round(inv.total * 100);
    if (paid > total)
      issues.push({
        type: "overpayment",
        invoiceId: inv.id,
        amount: (paid - total) / 100,
      });
    if (inv.status === "paga" && paid < total)
      issues.push({
        type: "paid_without_receipts",
        invoiceId: inv.id,
        remaining: (total - paid) / 100,
      });
    if (["rascunho", "cancelada"].includes(inv.status) && paid > 0)
      issues.push({ type: "inactive_with_receipts", invoiceId: inv.id });
    const group = byOrder.get(inv.orderServiceId) || [];
    group.push(inv);
    byOrder.set(inv.orderServiceId, group);
  }
  for (const [orderId, group] of byOrder) {
    if (group.filter((i) => i.status !== "cancelada").length > 1)
      issues.push({ type: "multiple_active_invoices", orderId });
    if (
      legacyInvoices.some((i) => i.orderId === orderId) ||
      legacyPayments.some((p) => p.orderId === orderId)
    )
      issues.push({ type: "mixed_ledgers", orderId });
  }
  for (const orderId of new Set(legacyPayments.map((p) => p.orderId))) {
    const billed = legacyInvoices
      .filter((i) => i.orderId === orderId)
      .reduce((sum, i) => sum + Math.round(i.amount * 100), 0);
    const paid = legacyPayments
      .filter((p) => p.orderId === orderId)
      .reduce((sum, p) => sum + Math.round(p.amount * 100), 0);
    if (paid > billed)
      issues.push({
        type: "legacy_credit_or_unbilled_payment",
        orderId,
        amount: (paid - billed) / 100,
      });
  }
  return { issueCount: issues.length, issues };
}
module.exports = { audit };
