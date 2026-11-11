const periodFields = ["trialEndsAt", "currentPeriodEnd"];
const warningDays = 7;
const warningLimit = now => new Date(+now + warningDays * 86400000);
function billingEnd(tenant) {
  const date = tenant.currentPeriodEnd ?? tenant.trialEndsAt;
  return date ? new Date(date) : null;
}
const validPeriod = now => ({
  OR: periodFields.map(field => ({ [field]: { gte: now } })),
});
const endsBefore = date => ({
  AND: periodFields.map(field => ({
    OR: [{ [field]: null }, { [field]: { lt: date } }],
  })),
});
const overdue = now => ({ isActive: true, ...endsBefore(now) });
const billingPeriod = filter => ({
  OR: [
    { currentPeriodEnd: filter },
    { currentPeriodEnd: null, trialEndsAt: filter },
  ],
});
const expiring = now => billingPeriod({ gte: now, lte: warningLimit(now) });
const billingOverdue = now => billingPeriod({ lt: now });
module.exports = { billingEnd, validPeriod, overdue, billingOverdue, expiring, warningDays, warningLimit };
