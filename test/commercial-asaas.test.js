const { test } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const { createService, periodEnd } = require("../src/modules/monthlyPayment/service");
const { verifyWebhook, configuration, invoiceUrl } = require("../src/modules/monthlyPayment/asaas");

test("Asaas checkout validates configuration, webhook token and hosted invoice URLs", () => {
  assert.throws(() => configuration({}), { status: 503 });
  assert.throws(() => verifyWebhook("wrong", "secret"), { status: 401 });
  verifyWebhook("secret", "secret");
  assert.equal(invoiceUrl("https://asaas.com.evil.example/i/1"), null);
  assert.equal(invoiceUrl("https://www.asaas.com/i/1"), "https://www.asaas.com/i/1");
  assert.equal(periodEnd("2027-01-31", 0).toISOString(), "2027-03-01T02:59:59.999Z");
});

test("checkout provisions only after a reconciled payment and renewals preserve manual blocking", async () => {
  let signup, tenant, checkoutBody;
  let provisions = 0;
  const events = new Set();
  const charges = new Map();
  const db = {
    commercialSignup: {
      findUnique: async ({ where }) => signup && Object.entries(where).every(([key, value]) => signup[key] === value) ? { ...signup } : null,
      findUniqueOrThrow: async () => ({ ...signup }),
      findFirst: async ({ where }) => where.OR.some(filter => Object.entries(filter).every(([key, value]) => signup[key] === value)) ? { ...signup } : null,
      create: async ({ data }) => (signup = { status: "PENDING", tenantId: null, ...data }),
      update: async ({ data }) => (signup = { ...signup, ...data }),
      updateMany: async ({ data }) => { signup = { ...signup, ...data }; return { count: 1 }; },
    },
    commercialCharge: {
      findUnique: async ({ where }) => charges.get(where.id) || null,
      upsert: async ({ where, create, update }) => charges.set(where.id, charges.has(where.id) ? { ...charges.get(where.id), ...update } : create),
      findFirst: async ({ where }) => [...charges.values()].filter(charge =>
        charge.state === where.state && charge.valueCents === where.valueCents)
        .sort((first, second) => second.dueDate.localeCompare(first.dueDate))[0],
    },
    commercialWebhookEvent: {
      findUnique: async ({ where }) => events.has(where.id),
      createMany: async ({ data }) => {
        if (events.has(data.id)) return { count: 0 };
        events.add(data.id);
        return { count: 1 };
      },
    },
    tenant: {
      findFirst: async () => tenant,
      create: async ({ data }) => { provisions++; return (tenant = { id: 12, isActive: true, ...data }); },
      update: async ({ data }) => (tenant = { ...tenant, ...data }),
    },
    $queryRaw: async () => {},
    $transaction: async fn => fn(db),
  };
  const clock = () => new Date("2026-11-09T12:00:00Z");
  const service = createService(db, clock);
  const config = { origin: "https://stoneflow.example", graceDays: 3 };
  const payment = {
    id: "pay_first", checkoutSession: "checkout-1", subscription: "sub_1",
    value: 99, dueDate: "2026-11-09", status: "PENDING",
  };
  let live = payment;
  const provider = {
    createCheckout: async body => { checkoutBody = body; return { id: "checkout-1" }; },
    checkoutUrl: id => "https://asaas.com/checkoutSession/show?id=" + id,
    paymentsForCheckout: async () => ({ data: [live] }),
    payment: async () => live,
  };
  const input = { companyName: "Oficina Exemplo", companyDocument: "12.345.678/0001-00",
    adminName: "Ana", adminEmail: "ana@example.com", password: "example-long-password", value: 1 };
  const checkout = await service.start(input, provider, config);
  assert.equal(checkoutBody.items[0].value, 99);
  assert.equal(checkoutBody.subscription.cycle, "MONTHLY");
  assert.equal(checkoutBody.externalReference, checkout.reference);
  assert.equal(await bcrypt.compare(input.password, signup.passwordHash), true);
  assert.deepEqual(await service.start(input, provider, config), checkout);
  await assert.rejects(service.start({ ...input, password: "wrong-password-2026" }, provider, config), { status: 409 });
  assert.equal((await service.status(checkout.reference)).status, "PENDING");

  await service.webhook({ id: "evt_checkout", event: "CHECKOUT_PAID", checkout: { id: "checkout-1" } }, provider, config);
  assert.equal(signup.subscriptionId, "sub_1");
  assert.equal(tenant, undefined);
  const send = async (id, event) => service.webhook({ id, event, payment: { id: live.id, subscription: live.subscription } }, provider, config);
  live = { ...payment, status: "CONFIRMED" };
  await send("evt_first", "PAYMENT_CONFIRMED");
  await send("evt_first", "PAYMENT_CONFIRMED");
  assert.equal(provisions, 1);
  assert.equal(signup.passwordHash, null);
  assert.equal(signup.status, "ACTIVE");
  assert.equal(tenant.users.create.role, "TENANT_ADMIN");
  assert.equal(await bcrypt.compare(input.password, tenant.users.create.password), true);
  assert.equal(tenant.currentPeriodEnd.toISOString(), "2026-12-13T02:59:59.999Z");

  tenant.isActive = false;
  live = { ...live, checkoutSession: null, id: "pay_renewal", dueDate: "2026-12-09" };
  await send("evt_renewal", "PAYMENT_RECEIVED");
  assert.equal(tenant.isActive, false);
  assert.equal(tenant.currentPeriodEnd.toISOString(), "2027-01-13T02:59:59.999Z");
  live = { ...live, status: "REFUNDED" };
  await send("evt_refund", "PAYMENT_REFUNDED");
  assert.equal(tenant.currentPeriodEnd.toISOString(), "2026-12-13T02:59:59.999Z");
  await service.webhook({ id: "evt_cancel", event: "SUBSCRIPTION_DELETED", subscription: { id: "sub_1" } }, provider, config);
  assert.equal(tenant.currentPeriodEnd.toISOString(), "2026-12-10T02:59:59.999Z");
});
