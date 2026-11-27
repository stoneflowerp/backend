const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createService, trialExpired } = require("../src/modules/abacatePay/service");
const { configuration, checkoutUrl, verifyWebhook, canServeTenant } = require("../src/modules/abacatePay/gateway");
const { sign, verify } = require("../src/modules/abacatePay/renewalToken");
const { fingerprint } = require("../src/modules/auth/session");
const url = "https://app.abacatepay.com/pay/bill_fixture";

function fixture() {
  const tenant = { id: 5, isActive: true, status: "TRIAL", monthlyPrice: 85.45, trialEndsAt: new Date("2026-01-20") };
  const user = { id: 3, tenantId: 5, role: "ADMIN", password: "hash", status: "ACTIVE" };
  const claims = { sub: "3", tenant: 5, version: fingerprint(user.password) };
  const rows = [];
  let now = new Date("2026-01-31T15:00:00Z");
  let queue = Promise.resolve();
  let managed = false;
  const db = {
    $queryRaw: async () => [],
    $transaction(fn) {
      const run = queue.then(() => fn(db));
      queue = run.catch(() => {});
      return run;
    },
    tenant: {
      findUnique: async () => tenant,
      update: async ({ data }) => Object.assign(tenant, data),
    },
    user: { findFirst: async ({ where }) => where.id === user.id && where.tenantId === user.tenantId ? user : null },
    commercialSignup: { findUnique: async () => managed ? { id: randomUUID() } : null },
    abacatePayRenewal: {
      findFirst: async ({ where }) => rows.find(row => row.tenantId === where.tenantId && !row.closedAt && row.devMode === where.devMode),
      findUnique: async ({ where }) => rows.find(row => Object.entries(where).every(([key,value]) => row[key] === value)),
      create: async ({ data }) => rows.push(data),
      update: async ({ where, data }) => Object.assign(rows.find(row => row.id === where.id), data),
    },
  };
  let status = "PENDING";
  const checkout = reference => ({ id: "bill_fixture", externalId: reference, amount: 8545, devMode: false, status, paidAmount: 8999, url });
  const gateway = {
    devMode: false,
    create: async (reference, cents) => { assert.equal(cents, 8545); return checkout(reference); },
    check: async () => checkout(rows[0].id),
  };
  return {
    service: createService(db, () => now, () => claims), gateway, tenant, user, rows,
    setManaged: () => { managed = true; }, pay: () => { status = "PAID"; },
  };
}

test("a renewal token is restricted to its own purpose and expires independently of login", () => {
  const old = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "integration-test-secret";
  try {
    const user = { id: 3, tenantId: 5, password: "hash", role: "ADMIN" };
    const token = sign(user);
    const claims = verify(token);
    assert.equal(claims.tenant, 5);
    assert.equal(claims.sub, "3");
    assert.equal(claims.exp - claims.iat, 900);
    assert.throws(() => require("jsonwebtoken").verify(token, process.env.JWT_SECRET));
    assert.throws(() => verify(require("../src/modules/auth/session").signSession(user, {})), { status: 401 });
  } finally {
    if (old === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = old;
  }
});
test("renewal uses configured tenant price, reuses the open checkout and keeps Asaas tenants separate", async () => {
  const f = fixture();
  assert.equal(trialExpired(f.tenant), true);
  const result = await Promise.all([f.service.start("token", f.gateway), f.service.start("token", f.gateway)]);
  assert.deepEqual(result, [{ url, amountCents: 8545 }, { url, amountCents: 8545 }]);
  assert.equal(f.rows.length, 1);
  f.setManaged();
  await assert.rejects(f.service.start("token", f.gateway), { status: 409 });
  f.user.role = "TECHNICIAN";
  await assert.rejects(f.service.start("token", f.gateway), { status: 403 });
});
test("only a confirmed payment with the matching original amount extends access once", async () => {
  const f = fixture();
  await f.service.start("token", f.gateway);
  const reference = f.rows[0].id;
  assert.deepEqual(await f.service.confirm(reference, f.gateway), { paid: false });
  f.pay();
  await assert.rejects(f.service.confirm(reference, {
    ...f.gateway, check: async () => ({ ...await f.gateway.check(), amount: 100 }),
  }), { status: 409 });
  assert.equal(f.tenant.currentPeriodEnd, undefined);
  const event = { event: "checkout.completed", apiVersion: 2, devMode: false, data: { checkout: { id: "bill_fixture" } } };
  await Promise.all([f.service.confirm(reference, f.gateway), f.service.webhook(event, f.gateway)]);
  assert.equal(f.tenant.currentPeriodEnd.toISOString(), "2026-03-01T02:59:59.999Z");
  assert.equal(f.tenant.status, "ACTIVE");
  await assert.rejects(f.service.confirm(reference, { ...f.gateway, devMode: true }), { status: 404 });
});
test("a company blocked after checkout stays blocked after confirmation", async () => {
  const f = fixture();
  await f.service.start("token", f.gateway);
  Object.assign(f.tenant, { isActive: false, status: "BLOCKED", currentPeriodEnd: new Date("2026-02-10T02:59:59.999Z") });
  f.pay();
  await f.service.confirm(f.rows[0].id, f.gateway);
  assert.equal(f.tenant.isActive, false);
  assert.equal(f.tenant.status, "BLOCKED");
  assert.equal(f.tenant.currentPeriodEnd.toISOString(), "2026-03-10T02:59:59.999Z");
});
test("provider configuration and checkout redirects use trusted HTTPS origins", () => {
  assert.equal(configuration({}), null);
  const env = { ABACATEPAY_MODE: "test", ABACATEPAY_API_KEY: "abc_dev_fixture", ABACATEPAY_WEBHOOK_SECRET: "x".repeat(32), STONEFLOW_PUBLIC_ORIGIN: "https://example.com" };
  assert.equal(configuration(env).devMode, true);
  assert.equal(configuration({ ...env, NODE_ENV: "production" }), null);
  assert.equal(configuration({ ...env, NODE_ENV: "production", ABACATEPAY_TEST_TENANT_ID: "1" }), null);
  const hosted = configuration({ ...env, NODE_ENV: "production", ABACATEPAY_TEST_TENANT_ID: "5" });
  assert.equal(canServeTenant(hosted, 5), true);
  assert.equal(canServeTenant(hosted, 6), false);
  assert.equal(configuration({ ...env, ABACATEPAY_API_KEY: "abc_prod_fixture" }), null);
  assert.throws(() => checkoutUrl("https://app.abacatepay.com.example.com/pay/test"), { status: 502 });
  assert.throws(() => verifyWebhook(Buffer.from("{}"), "fake-signature", env.ABACATEPAY_WEBHOOK_SECRET, configuration(env)), { status: 401 });
  const signature = "btOTYpYh2iXacXX7WTJnxj6Gbz7vMaZoyH4oNEwiYzU=";
  verifyWebhook(Buffer.from("{ }"), signature, env.ABACATEPAY_WEBHOOK_SECRET, configuration(env));
  assert.throws(() => verifyWebhook(Buffer.from("{}"), signature, env.ABACATEPAY_WEBHOOK_SECRET, configuration(env)), { status: 401 });
  assert.throws(() => verifyWebhook(Buffer.from("{ }"), signature, "wrong", configuration(env)), { status: 401 });
  assert.equal(checkoutUrl(url), url);
});
test("hosted test mode prevents starting or confirming a checkout for another tenant", async () => {
  const f = fixture();
  const isolated = { ...f.gateway, devMode: true, testTenantId: 8, check: async () => assert.fail("consultou outra empresa") };
  await assert.rejects(f.service.start("token", isolated), { status: 403 });
  await f.service.start("token", f.gateway);
  f.rows[0].devMode = true;
  await assert.rejects(f.service.confirm(f.rows[0].id, isolated), { status: 404 });
  await f.service.webhook({ event: "checkout.completed", apiVersion: 2, devMode: true, data: { checkout: { id: "bill_fixture" } } }, isolated);
  assert.equal(f.tenant.currentPeriodEnd, undefined);
});
test("gateway resolves a product at the configured price and looks up checkout by provider ID", async t => {
  const axios = require("axios");
  const calls = [];
  const result = { id: "bill_fixture", status: "PAID", amount: 9900, paidAmount: 9900 };
  const config = { origin: "https://stoneflowerp.com.br", key: "fixture", devMode: false };
  t.mock.method(axios, "create", options => {
    assert.equal(options.baseURL, "https://api.abacatepay.com/v2");
    assert.equal(options.headers.Authorization, "Bearer " + config.key);
    return { request: async params => {
      calls.push(params);
      const responses = {
        "/products/list": [],
        "/products/create": { id: "prod_fixture", price: 9900, currency: "BRL", status: "ACTIVE", devMode: false },
        "/checkouts/create": { url },
        "/checkouts/get": result,
      };
      return { data: { success: true, data: responses[params.url] } };
    } };
  });
  const provider = require("../src/modules/abacatePay/gateway").client(config);
  assert.equal((await provider.create("order", 9900)).url, url);
  assert.equal(await provider.check("bill_fixture"), result);
  assert.deepEqual(calls, [
    { method: "GET", url: "/products/list", params: { externalId: "stoneflow-mensalidade-9900" } },
    { method: "POST", url: "/products/create", data: {
      externalId: "stoneflow-mensalidade-9900", name: "StoneFlow ERP · mensalidade", price: 9900, currency: "BRL",
    } },
    { method: "POST", url: "/checkouts/create", data: {
      externalId: "order", items: [{ id: "prod_fixture", quantity: 1 }],
      completionUrl: config.origin + "/subscription/retorno?reference=order", returnUrl: config.origin + "/subscription",
    } },
    { method: "GET", url: "/checkouts/get", params: { id: "bill_fixture" } },
  ]);
});
