const bcrypt = require("bcrypt");
const { randomUUID } = require("node:crypto");
const { prisma } = require("../../utils/prisma");
const { fail } = require("../finances/domain");
const { ensureAvailable, provisionTenant } = require("../auth/provisionTenant");
const { invoiceUrl } = require("./asaas");

const PRICE_CENTS = 9900;
const CHECKOUT_MINUTES = 60;
const referencePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const paidStates = ["CONFIRMED", "RECEIVED"];
const paymentEvents = new Set([
  "PAYMENT_CREATED", "PAYMENT_UPDATED", "PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_OVERDUE",
  "PAYMENT_DELETED", "PAYMENT_RESTORED", "PAYMENT_REFUNDED", "PAYMENT_PARTIALLY_REFUNDED",
  "PAYMENT_REFUND_IN_PROGRESS", "PAYMENT_CHARGEBACK_REQUESTED", "PAYMENT_CHARGEBACK_DISPUTE",
  "PAYMENT_AWAITING_CHARGEBACK_REVERSAL", "PAYMENT_RECEIVED_IN_CASH_UNDONE",
]);
const checkoutEvents = new Set(["CHECKOUT_CREATED", "CHECKOUT_PAID", "CHECKOUT_CANCELED", "CHECKOUT_EXPIRED"]);
const cancellationEvents = new Set(["SUBSCRIPTION_INACTIVATED", "SUBSCRIPTION_DELETED"]);
const terminalCheckout = { CHECKOUT_CANCELED: "CANCELED", CHECKOUT_EXPIRED: "EXPIRED" };
const eraseCredentials = { passwordHash: null, companyName: null, adminEmail: null, adminName: null };
const brazilDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", dateStyle: "short" });
const tenantName = document => "empresa-" + document.toLowerCase();

function field(value, label, max) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) fail(label + " inválido.");
  return value.trim();
}

function signupInput(input) {
  const companyName = field(input?.companyName, "Nome da empresa", 150);
  const adminName = field(input.adminName, "Nome do responsável", 150);
  const adminEmail = field(input.adminEmail, "E-mail", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) fail("E-mail inválido.");
  const companyDocument = field(input.companyDocument, "CNPJ", 24).replace(/[.\/-]/g, "").toUpperCase();
  if (!/^[A-Z0-9]{12}\d{2}$/.test(companyDocument)) fail("Informe o CNPJ da empresa.");
  const password = input.password;
  if (typeof password !== "string" || password.trim().length < 12 || Buffer.byteLength(password) > 72)
    fail("A senha deve ter pelo menos 12 caracteres e no máximo 72 bytes.");
  return { companyName, companyDocument, adminName, adminEmail, password };
}

function validDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function periodEnd(day, graceDays) {
  const [year, month, date] = day.split("-").map(Number);
  const next = new Date(Date.UTC(year, month, Math.min(date, new Date(Date.UTC(year, month + 1, 0)).getUTCDate())));
  next.setUTCDate(next.getUTCDate() + graceDays);
  return new Date(next.toISOString().slice(0, 10) + "T23:59:59.999-03:00");
}

function createService(db = prisma, clock = () => new Date()) {
  async function start(input, asaas, config) {
    const { password, ...identity } = signupInput(input);
    const document = identity.companyDocument;
    await ensureAvailable(db, document, tenantName(document));
    const existing = await db.commercialSignup.findUnique({ where: { openDocument: document } });
    if (existing?.status === "PENDING" && existing.checkoutId && existing.adminEmail === identity.adminEmail &&
        await bcrypt.compare(password, existing.passwordHash || "")) {
      return { reference: existing.id, url: asaas.checkoutUrl(existing.checkoutId) };
    }
    if (existing) {
      const abandoned = !existing.checkoutId && existing.status === "PENDING" &&
        clock() - existing.createdAt > (CHECKOUT_MINUTES + 5) * 60000;
      if (!abandoned) fail("Já existe uma contratação em andamento para esta empresa.", 409);
      await db.commercialSignup.updateMany({
        where: { id: existing.id, status: "PENDING", checkoutId: null },
        data: { status: "EXPIRED", openDocument: null, ...eraseCredentials },
      });
    }
    const id = randomUUID();
    try {
      await db.commercialSignup.create({ data: {
        ...identity, id, openDocument: document, priceCents: PRICE_CENTS, passwordHash: await bcrypt.hash(password, 12),
      } });
    } catch (error) {
      if (error.code === "P2002") fail("Já existe uma contratação em andamento para esta empresa.", 409);
      throw error;
    }
    const back = config.origin + "/obrigado?referencia=" + id;
    let checkout;
    try {
      checkout = await asaas.createCheckout({
        billingTypes: ["CREDIT_CARD"], chargeTypes: ["RECURRENT"], minutesToExpire: CHECKOUT_MINUTES,
        externalReference: id, callback: { successUrl: back, cancelUrl: back, expiredUrl: back },
        items: [{ name: "StoneFlow ERP", description: "Plano mensal StoneFlow ERP", quantity: 1, value: PRICE_CENTS / 100 }],
        subscription: { cycle: "MONTHLY", nextDueDate: brazilDate.format(clock()) + " 00:00:00" },
      });
    } catch (error) {
      if (error.rejected) await db.commercialSignup.updateMany({
        where: { id, status: "PENDING", checkoutId: null },
        data: { status: "CANCELED", openDocument: null, ...eraseCredentials },
      });
      throw error;
    }
    if (typeof checkout.id !== "string" || !checkout.id || checkout.id.length > 120) fail("Checkout sem identificação.", 502);
    const saved = await db.commercialSignup.updateMany({
      where: { id, status: "PENDING", OR: [{ checkoutId: null }, { checkoutId: checkout.id }] },
      data: { checkoutId: checkout.id },
    });
    if (!saved.count) fail("O checkout deixou de estar disponível. Inicie uma nova contratação.", 409);
    return { reference: id, url: asaas.checkoutUrl(checkout.id) };
  }

  async function status(reference) {
    if (typeof reference !== "string" || !referencePattern.test(reference)) fail("Contratação não encontrada.", 404);
    const row = await db.commercialSignup.findUnique({
      where: { id: reference }, select: { status: true, tenantId: true },
    });
    if (!row) fail("Contratação não encontrada.", 404);
    return row;
  }

  async function refreshAccess(tx, row, graceDays) {
    const paid = await tx.commercialCharge.findFirst({
      where: { signupId: row.id, state: "PAID", valueCents: row.priceCents },
      orderBy: { dueDate: "desc" }, select: { dueDate: true },
    });
    const end = paid ? periodEnd(paid.dueDate, row.canceledAt ? 0 : graceDays) : null;
    if (row.tenantId) {
      await tx.tenant.update({ where: { id: row.tenantId }, data: { currentPeriodEnd: end } });
      return;
    }
    if (!end || end < clock() || !row.passwordHash || row.status !== "PENDING") return;
    const name = tenantName(row.companyDocument);
    await ensureAvailable(tx, row.companyDocument, name);
    const tenant = await provisionTenant(tx, {
      name, companyDocument: row.companyDocument, companyName: row.companyName,
      adminName: row.adminName, adminEmail: row.adminEmail, passwordHash: row.passwordHash,
      status: "ACTIVE", currentPeriodEnd: end, monthlyPrice: row.priceCents / 100, plan: "MONTHLY",
    }, { id: true });
    await tx.commercialSignup.update({
      where: { id: row.id }, data: { tenantId: tenant.id, status: "ACTIVE", ...eraseCredentials },
    });
  }

  async function recordPayment(tx, row, payment, graceDays) {
    if (!payment || typeof payment.id !== "string" || typeof payment.subscription !== "string" ||
        !validDay(payment.dueDate) || !Number.isFinite(payment.value)) return;
    if (row.subscriptionId && row.subscriptionId !== payment.subscription) return;
    if (!row.subscriptionId) {
      row = await tx.commercialSignup.update({ where: { id: row.id }, data: { subscriptionId: payment.subscription } });
    }
    const valueCents = Math.round(payment.value * 100);
    const state = !payment.deleted && paidStates.includes(payment.status) && !payment.refunds?.length ? "PAID"
      : !payment.deleted && ["PENDING", "OVERDUE"].includes(payment.status) ? "OPEN" : "VOID";
    const values = { valueCents, dueDate: payment.dueDate, state, invoiceUrl: invoiceUrl(payment.invoiceUrl) };
    const previous = await tx.commercialCharge.findUnique({ where: { id: payment.id } });
    if (previous && previous.signupId !== row.id) return;
    await tx.commercialCharge.upsert({ where: { id: payment.id }, create: { id: payment.id, signupId: row.id, ...values }, update: values });
    if (state === "PAID" || previous?.state === "PAID") await refreshAccess(tx, row, graceDays);
  }

  async function webhook(event, asaas, config) {
    const kind = event?.event;
    if (!checkoutEvents.has(kind) && !paymentEvents.has(kind) && !cancellationEvents.has(kind)) return;
    if (typeof event.id !== "string" || !event.id || event.id.length > 160) fail("Identificador do evento inválido.");
    if (await db.commercialWebhookEvent.findUnique({ where: { id: event.id } })) return;
    const checkoutId = checkoutEvents.has(kind) ? event.checkout?.id : event.payment?.checkoutSession;
    const subscriptionId = cancellationEvents.has(kind) ? event.subscription?.id : event.payment?.subscription;
    const reference = checkoutEvents.has(kind) ? event.checkout?.externalReference : null;
    const selectors = [
      ...(typeof checkoutId === "string" && checkoutId ? [{ checkoutId }] : []),
      ...(typeof subscriptionId === "string" && subscriptionId ? [{ subscriptionId }] : []),
      ...(typeof reference === "string" && referencePattern.test(reference) ? [{ id: reference }] : []),
    ];
    const charge = paymentEvents.has(kind) && typeof event.payment?.id === "string"
      ? await db.commercialCharge.findUnique({ where: { id: event.payment.id }, select: { signupId: true } }) : null;
    if (charge) selectors.push({ id: charge.signupId });
    if (!selectors.length) return;
    const signup = await db.commercialSignup.findFirst({ where: { OR: selectors }, select: { id: true } });
    if (!signup) return;
    await db.$transaction(async tx => {
      const recorded = await tx.commercialWebhookEvent.createMany({
        data: { id: event.id, kind }, skipDuplicates: true,
      });
      if (!recorded.count) return;
      await tx.$queryRaw`SELECT id FROM commercial_signups WHERE id = ${signup.id} FOR UPDATE`;
      let row = await tx.commercialSignup.findUniqueOrThrow({ where: { id: signup.id } });
      if (checkoutEvents.has(kind)) {
        if (typeof checkoutId !== "string" || !checkoutId || (row.checkoutId && row.checkoutId !== checkoutId)) return;
        if (!row.checkoutId) row = await tx.commercialSignup.update({ where: { id: row.id }, data: { checkoutId } });
        if (terminalCheckout[kind] && !row.tenantId && !row.subscriptionId) {
          await tx.commercialSignup.update({ where: { id: row.id }, data: { status: terminalCheckout[kind], openDocument: null, ...eraseCredentials } });
        }
        if (kind === "CHECKOUT_PAID") {
          const payments = await asaas.paymentsForCheckout(checkoutId);
          for (const payment of payments.data || []) {
            if (payment.checkoutSession && payment.checkoutSession !== checkoutId) continue;
            await recordPayment(tx, row, payment, config.graceDays);
            row = await tx.commercialSignup.findUniqueOrThrow({ where: { id: row.id } });
          }
          if (!row.subscriptionId) fail("Cobrança do checkout ainda não disponível para conciliação.", 503);
        }
      } else if (paymentEvents.has(kind) && typeof event.payment?.id === "string") {
        const payment = kind === "PAYMENT_DELETED"
          ? { ...event.payment, subscription: event.payment.subscription || (charge && row.subscriptionId), deleted: true }
          : await asaas.payment(event.payment.id);
        if (kind === "PAYMENT_DELETED" && charge?.signupId === row.id && !validDay(payment.dueDate)) {
          await tx.commercialCharge.update({ where: { id: event.payment.id }, data: { state: "VOID" } });
          await refreshAccess(tx, row, config.graceDays);
          return;
        }
        if ((row.subscriptionId && row.subscriptionId === payment.subscription) ||
            (row.checkoutId && row.checkoutId === (payment.checkoutSession || checkoutId)))
          await recordPayment(tx, row, payment, config.graceDays);
      } else if (cancellationEvents.has(kind) && row.subscriptionId === subscriptionId) {
        row = await tx.commercialSignup.update({ where: { id: row.id }, data: { canceledAt: row.canceledAt || clock() } });
        await refreshAccess(tx, row, config.graceDays);
      }
    }, { timeout: 15000 });
  }

  async function billingLink(tenantId) {
    const signup = await db.commercialSignup.findUnique({ where: { tenantId }, select: { id: true, canceledAt: true } });
    if (!signup) return { managed: false, url: null };
    const charge = !signup.canceledAt && await db.commercialCharge.findFirst({
      where: { signupId: signup.id, state: "OPEN", invoiceUrl: { not: null } },
      orderBy: { dueDate: "desc" }, select: { invoiceUrl: true },
    });
    return { managed: true, url: invoiceUrl(charge?.invoiceUrl) };
  }
  return { start, status, webhook, billingLink };
}

module.exports = { ...createService(), createService, periodEnd, signupInput, PRICE_CENTS };
