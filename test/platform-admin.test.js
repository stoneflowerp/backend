const { test } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { createService, accessState } = require("../src/modules/platformAdmin/service");
const { requirePlatformAdmin, canManageUserRole } = require("../src/modules/platformAdmin/policy");

test("tenant creation preserves all digits in a pasted and formatted CNPJ", async () => {
  const input = {
    name: "oficina-teste", companyName: "Oficina Teste",
    companyDocument: "  01.234.567 /\u00a00001\u201190\u200b ",
    adminName: "Admin Teste", adminEmail: "admin@example.com",
    adminPassword: "senha-teste-123", trialEndsAt: "2099-12-31",
  };
  const db = {
    $transaction: fn => fn({
      tenant: { findFirst: async () => null },
      platformTenantAudit: { create: async () => {} },
    }),
  };
  const service = createService(db, async (_tx, values) => {
    assert.equal(values.companyDocument, "01234567000190");
    return { id: 2 };
  });
  assert.equal((await service.createTenant(input, "admin@example.com")).id, 2);
  await assert.rejects(service.createTenant({ ...input, companyDocument: "0123456700019" }, "admin@example.com"), /recebidos 13/);
  await assert.rejects(service.createTenant({ ...input, companyDocument: "A01234567000190" }, "admin@example.com"), /caracteres inválidos/);
});

test("only tenant 1 administrators can enter the platform routes", async t => {
  const app = express();
  app.use("/platform-admin", require("../src/routes/platformAdmin"));
  app.get("/policy", (req, _res, next) => {
    req.user = { tenantId: Number(req.query.tenantId), role: req.query.role };
    next();
  }, requirePlatformAdmin, (_req, res) => res.sendStatus(204));
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  for (const [method, path] of [["GET", "/tenants"], ["POST", "/tenants"], ["PATCH", "/tenants/1"], ["GET", "/tenants/1/history"], ["POST", "/login"]]) {
    const response = await fetch(base + "/platform-admin" + path, { method });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
  }
  for (const [tenantId, role, status] of [[1, "ADMIN", 204], [2, "ADMIN", 403], [1, "TENANT_ADMIN", 403], [1, "TECHNICIAN", 403]]) {
    assert.equal((await fetch(base + "/policy?tenantId=" + tenantId + "&role=" + role)).status, status);
  }
});

test("tenant 1 users cannot assign or manage the ADMIN role without already having it", () => {
  assert.equal(canManageUserRole({ tenantId: 1, role: "TENANT_ADMIN" }, "USER", "ADMIN"), false);
  assert.equal(canManageUserRole({ tenantId: 1, role: "TENANT_ADMIN" }, "TECHNICIAN"), true);
  assert.equal(canManageUserRole({ tenantId: 1, role: "ADMIN" }, "ADMIN"), true);
  assert.equal(canManageUserRole({ tenantId: 2, role: "TENANT_ADMIN" }, "ADMIN"), true);
});

test("platform changes cannot block the principal tenant or remove its current access", async () => {
  const revision = new Date("2026-01-01T00:00:00Z");
  const tx = {
    $queryRaw: async () => {},
    tenant: {
      findUnique: async () => ({ id: 1, isActive: true, trialEndsAt: null, currentPeriodEnd: new Date("2099-01-01"), updatedAt: revision }),
      update: async () => assert.fail("protected tenant was updated"),
    },
  };
  const service = createService({ $transaction: fn => fn(tx) });
  const edit = { reason: "Validação", updatedAt: revision.toISOString() };
  await assert.rejects(service.updateTenant(1, { ...edit, isActive: false }, "admin@example.com"), { status: 409 });
  await assert.rejects(service.updateTenant(1, { ...edit, currentPeriodEnd: null }, "admin@example.com"), { status: 409 });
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
