const { test } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const express = require("express");
const jwt = require("jsonwebtoken");
const { createService, accessState } = require("../src/modules/platformAdmin/service");
const { createAuth } = require("../src/modules/platformAdmin/auth");

test("platform HTTP login is independent of tenant sessions", async t => {
  const password = "a test-only admin password";
  const email = "ops@example.com";
  process.env.PLATFORM_ADMIN_EMAIL = email;
  process.env.PLATFORM_ADMIN_PASSWORD_HASH = await bcrypt.hash(password, 4);
  process.env.PLATFORM_ADMIN_JWT_SECRET = "a distinct platform secret used only for testing";
  process.env.JWT_SECRET = "tenant test secret";
  const app = express();
  app.use(express.json());
  app.use("/platform-admin", require("../src/routes/platformAdmin"));
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const request = (path, options) => fetch(`http://127.0.0.1:${server.address().port}/platform-admin${path}`, options);
  const tenantToken = jwt.sign({ id: 1, tenantId: 1, role: "ADMIN" }, process.env.JWT_SECRET);
  for (const path of ["/tenants", "/tenants/1/history", "/me"]) {
    assert.equal((await request(path)).status, 401);
    assert.equal((await request(path, { headers: { Authorization: "Bearer " + tenantToken } })).status, 401);
  }
  assert.equal((await request("/tenants/1", {
    method: "PATCH", headers: { Authorization: "Bearer " + tenantToken },
  })).status, 401);
  const signIn = password => request("/login", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal((await signIn("incorrect")).status, 401);
  const response = await signIn(password);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  const { token } = await response.json();
  const options = { headers: { Authorization: "Bearer " + token } };
  assert.deepEqual(await (await request("/me", options)).json(), { email });
  assert.throws(() => jwt.verify(token, process.env.JWT_SECRET));
  process.env.PLATFORM_ADMIN_PASSWORD_HASH = await bcrypt.hash("another test password", 4);
  assert.equal((await request("/me", options)).status, 401);
});

test("login throttles repeated failures and refuses a shared signing key", async () => {
  const password = "a test-only password";
  const secret = "a distinct platform secret used only for testing";
  const env = {
    PLATFORM_ADMIN_EMAIL: "admin@example.com",
    PLATFORM_ADMIN_PASSWORD_HASH: await bcrypt.hash(password, 4),
    PLATFORM_ADMIN_JWT_SECRET: secret,
    JWT_SECRET: secret,
  };
  let now = 1000;
  const auth = createAuth(env, () => now);
  const login = password => auth.login({ email: env.PLATFORM_ADMIN_EMAIL, password });
  await assert.rejects(login(password), { status: 503 });
  env.JWT_SECRET = "separate tenant secret";
  for (let attempt = 0; attempt < 12; attempt++)
    await assert.rejects(login("invalid"), { status: 401 });
  await assert.rejects(login(password), { status: 429 });
  now += 60000;
  assert.ok((await login(password)).token);
});

test("block, extend and unblock with an audit entry for each accepted revision", async () => {
  let row = {
    id: 8, isActive: true, status: "OVERDUE",
    trialEndsAt: null, currentPeriodEnd: null, plan: null, monthlyPrice: null,
    updatedAt: new Date("2026-01-01T00:00:00Z"),
  };
  const audit = [];
  const tx = {
    $queryRaw: async (_, id) => assert.equal(id, 8),
    tenant: {
      findUnique: async () => row,
      update: async ({ data }) => (row = { ...row, ...data }),
    },
    platformTenantAudit: { create: async ({ data }) => audit.push(data) },
  };
  const service = createService({ $transaction: operation => operation(tx) });
  const actor = "ops@example.com";
  const originalRevision = row.updatedAt.toISOString();
  const update = changes => service.updateTenant(8, {
    updatedAt: row.updatedAt.toISOString(), reason: "Pedido de suporte", ...changes,
  }, actor);
  assert.equal((await update({ isActive: false })).access, "BLOCKED");
  await assert.rejects(update({ isActive: true, updatedAt: originalRevision }), { status: 409 });
  await assert.rejects(update({ currentPeriodEnd: "2099-02-30" }), { status: 400 });
  assert.equal((await update({ isActive: true })).access, "OVERDUE");
  assert.equal((await update({ currentPeriodEnd: "2099-12-31", monthlyPrice: "49.90" })).access, "ACTIVE");
  assert.equal(row.currentPeriodEnd.toISOString(), "2100-01-01T02:59:59.999Z");
  assert.equal(row.monthlyPrice, 49.9);
  assert.deepEqual(audit.map(entry => [entry.action, entry.actor]), [["BLOCK", actor], ["UNBLOCK", actor], ["UPDATE", actor]]);
  assert.equal(audit[2].previous.currentPeriodEnd, null);
  assert.equal(audit[2].next.currentPeriodEnd, row.currentPeriodEnd.toISOString());
  assert.equal(accessState({ ...row, isActive: false }, new Date()), "BLOCKED");
});
