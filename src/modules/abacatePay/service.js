const { randomUUID } = require("node:crypto");
const { prisma } = require("../../utils/prisma");
const { cents, day, fail, id } = require("../finances/domain");
const { fingerprint } = require("../auth/session");
const { periodEnd, PRICE_CENTS } = require("../monthlyPayment/service");
const { canRenew, verify } = require("./renewalToken");
const { checkoutUrl, canServeTenant } = require("./gateway");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const providerId = value => typeof value === "string" && /^bill_[a-zA-Z0-9_-]{1,175}$/.test(value);
const trialExpired = tenant => !tenant.currentPeriodEnd && !tenant.lastPaymentAt && !!tenant.trialEndsAt;
const renewalPrice = tenant => tenant.monthlyPrice == null ? PRICE_CENTS : cents(tenant.monthlyPrice);
const activeUntil = tenant => Math.max(+new Date(tenant.currentPeriodEnd ?? 0), +new Date(tenant.trialEndsAt ?? 0));
const lockTenant = (tx, tenantId) => tx.$queryRaw`SELECT id FROM tenants WHERE id=${tenantId} FOR UPDATE`;

function createService(db = prisma, clock = () => new Date(), readToken = verify) {
  function validateCheckout(row, payment) {
    if (payment?.id !== row.providerCheckoutId || payment.externalId !== row.id ||
        payment.devMode !== row.devMode || payment.amount !== row.amountCents)
      fail("A cobrança na AbacatePay diverge da mensalidade registrada.", 409);
  }
  async function settle(tx, row, payment, tenant) {
    if (row.paidAt) return { paid: true };
    validateCheckout(row, payment);
    if (payment.status !== "PAID") return { paid: false };
    if (!Number.isSafeInteger(payment.paidAmount) || payment.paidAmount < row.amountCents)
      fail("O valor confirmado diverge da mensalidade.", 409);
    const paidAt = clock();
    const end = periodEnd(day(new Date(Math.max(+paidAt, activeUntil(tenant)))), 0);
    await tx.abacatePayRenewal.update({
      where: { id: row.id }, data: { paidAt, closedAt: paidAt, periodEnd: end },
    });
    await tx.tenant.update({ where: { id: tenant.id }, data: {
      currentPeriodEnd: end, lastPaymentAt: paidAt, ...(tenant.isActive && { status: "ACTIVE" }),
    } });
    return { paid: true };
  }
  async function start(token, gateway) {
    const claims = readToken(token);
    const tenantId = id(claims.tenant);
    const userId = id(claims.sub);
    if (!canServeTenant(gateway, tenantId)) fail("Checkout de teste restrito à empresa de homologação.", 403);
    return db.$transaction(async tx => {
      await lockTenant(tx, tenantId);
      const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
      const user = await tx.user.findFirst({ where: { id: userId, tenantId } });
      if (!tenant?.isActive || !user || !canRenew(user) ||
          !["ATIVO", "ACTIVE"].includes(String(user.status).toUpperCase()) || claims.version !== fingerprint(user.password))
        fail("A conta não pode regularizar esta assinatura.", 403);
      const now = clock();
      if (activeUntil(tenant) >= now) fail("O acesso da empresa já está ativo. Entre novamente.", 409);
      if (await tx.commercialSignup.findUnique({ where: { tenantId }, select: { id: true } }))
        fail("Esta assinatura é gerenciada pelo Asaas.", 409);
      const open = await tx.abacatePayRenewal.findFirst({
        where: { tenantId, closedAt: null, devMode: gateway.devMode },
        orderBy: { createdAt: "desc" },
      });
      if (open) {
        const payment = await gateway.check(open.providerCheckoutId);
        validateCheckout(open, payment);
        if (payment.status === "PAID") return settle(tx, open, payment, tenant);
        if (payment.status === "PENDING") return { url: checkoutUrl(open.checkoutUrl), amountCents: open.amountCents };
        if (!["EXPIRED", "CANCELLED", "REFUNDED"].includes(payment.status))
          fail("A cobrança anterior está em análise na AbacatePay.", 409);
        await tx.abacatePayRenewal.update({ where: { id: open.id }, data: { closedAt: now } });
      }
      const amountCents = renewalPrice(tenant);
      if (amountCents < 100) fail("O valor da mensalidade precisa ser configurado pelo administrador.", 409);
      const reference = randomUUID();
      const payment = await gateway.create(reference, amountCents);
      if (!providerId(payment?.id) || payment.status !== "PENDING") fail("Checkout inválido.", 502);
      const row = { id: reference, tenantId, amountCents, providerCheckoutId: payment.id, devMode: gateway.devMode };
      validateCheckout(row, payment);
      const url = checkoutUrl(payment.url);
      await tx.abacatePayRenewal.create({ data: { ...row, checkoutUrl: url } });
      return { url, amountCents };
    }, { timeout: 40000, maxWait: 8000 });
  }

  async function confirmRow(existing, gateway) {
    if (existing.devMode !== gateway.devMode || !canServeTenant(gateway, existing.tenantId))
      fail("Cobrança não encontrada neste ambiente.", 404);
    if (existing.paidAt) return { paid: true };
    const payment = await gateway.check(existing.providerCheckoutId);
    validateCheckout(existing, payment);
    if (payment.status !== "PAID") return { paid: false };
    return db.$transaction(async tx => {
      await lockTenant(tx, existing.tenantId);
      const row = await tx.abacatePayRenewal.findUnique({ where: { id: existing.id } });
      const tenant = await tx.tenant.findUnique({ where: { id: row.tenantId } });
      return settle(tx, row, payment, tenant);
    });
  }
  async function confirm(reference, gateway) {
    if (typeof reference !== "string" || !uuid.test(reference)) fail("Dados do pagamento inválidos.", 400);
    const row = await db.abacatePayRenewal.findUnique({ where: { id: reference } });
    if (!row) fail("Cobrança não encontrada.", 404);
    return confirmRow(row, gateway);
  }
  async function webhook(event, gateway) {
    if (event?.event !== "checkout.completed" || event.apiVersion !== 2 || event.devMode !== gateway.devMode) return;
    const checkoutId = event.data?.checkout?.id;
    if (!providerId(checkoutId)) fail("Checkout inválido.", 400);
    const row = await db.abacatePayRenewal.findUnique({ where: { providerCheckoutId: checkoutId } });
    if (!row || !canServeTenant(gateway, row.tenantId)) return;
    const result = await confirmRow(row, gateway);
    if (!result.paid) fail("Pagamento ainda não confirmado.", 409);
  }
  return { start, confirm, webhook };
}
module.exports = { ...createService(), createService, trialExpired, renewalPrice };
