const finance = require("../finances/service");
const { cents, day, dueDay } = require("../finances/domain");
function summarize(invoices, now = new Date()) {
  const today = day(now),
    upcoming = new Date(today + "T12:00:00Z");
  upcoming.setUTCDate(upcoming.getUTCDate() + 7);
  const stats = {
    totalOpen: 0,
    totalDue: 0,
    totalUpcoming: 0,
    totalPaid: 0,
    totalCancelled: 0,
    totalDraft: 0,
    amountOpen: 0,
    amountDue: 0,
    amountUpcoming: 0,
    amountPaid: 0,
    dsoCalculation: 0,
  };
  const paid = [];
  for (const inv of invoices) {
    if (inv.status === "cancelada") {
      stats.totalCancelled++;
      continue;
    }
    if (inv.status === "rascunho") {
      stats.totalDraft++;
      continue;
    }
    stats.amountPaid += cents(inv.amountPaid);
    if (inv.remaining > 0) {
      stats.totalOpen++;
      stats.amountOpen += cents(inv.remaining);
    }
    if (inv.remaining === 0) {
      stats.totalPaid++;
      if (inv.paidAt) paid.push(inv);
    } else if (inv.dueDate && dueDay(inv.dueDate) < today) {
      stats.totalDue++;
      stats.amountDue += cents(inv.remaining);
    } else if (
      inv.dueDate &&
      dueDay(inv.dueDate) <= upcoming.toISOString().slice(0, 10)
    ) {
      stats.totalUpcoming++;
      stats.amountUpcoming += cents(inv.remaining);
    }
  }
  for (const key of ["amountOpen", "amountDue", "amountUpcoming", "amountPaid"])
    stats[key] /= 100;
  if (paid.length)
    stats.dsoCalculation = Math.round(
      paid.reduce(
        (sum, i) =>
          sum +
          Math.max(0, (new Date(i.paidAt) - new Date(i.createdAt)) / 86400000),
        0,
      ) / paid.length,
    );
  return stats;
}
exports.summarize = summarize;
exports.getARDashboard = async (tenantId) => {
  const invoices = await finance.list(tenantId);
  return { summary: summarize(invoices), invoices };
};
exports.getAgingReport = async (tenantId) => {
  const invoices = await finance.list(tenantId),
    aging = { current: [], days30: [], days60: [], days90: [], days90plus: [] };
  for (const inv of invoices) {
    if (["cancelada", "rascunho"].includes(inv.status) || inv.remaining <= 0)
      continue;
    const d = inv.daysSinceDue;
    const key =
      d <= 0
        ? "current"
        : d <= 30
          ? "days30"
          : d <= 60
            ? "days60"
            : d <= 90
              ? "days90"
              : "days90plus";
    aging[key].push({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      client: inv.client,
      amount: inv.remaining,
    });
  }
  return aging;
};
