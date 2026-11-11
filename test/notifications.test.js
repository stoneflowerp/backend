const { test } = require("node:test");
const assert = require("node:assert/strict");
const { PGlite } = require("@electric-sql/pglite");
const { createService } = require("../src/modules/notifications/service");
const periods = require("../src/modules/platformAdmin/accessPeriods");

test("notifications scope operational alerts to the tenant and technician and platform alerts to tenant 1 admins", async () => {
  const pg = new PGlite();
  try {
    await pg.exec(`
      CREATE TABLE clients(id integer PRIMARY KEY,name text);
      CREATE TABLE order_services(id integer PRIMARY KEY,"tenantId" integer,"clientId" integer,status text,"assignedTo" integer,"slaDeadline" timestamp);
      CREATE TABLE item_estoques(id integer PRIMARY KEY,"tenantId" integer,nome text,sku text,quantidade integer,"estoqueMinimo" integer,ativo boolean);
      CREATE TABLE reserva_estoques(id integer PRIMARY KEY,"itemId" integer,status text,quantidade integer);
      CREATE TABLE invoices(id integer PRIMARY KEY,"tenantId" integer,"invoiceNumber" text,"orderServiceId" integer,"createdAt" timestamp,"dueDate" timestamp,total double precision,status text,"nfeStatus" text);
      CREATE TABLE payments(id integer PRIMARY KEY,"invoiceId" integer,amount double precision);
      CREATE TABLE order_invoices(id integer PRIMARY KEY,"orderId" integer,amount double precision,"issueDate" timestamp,"createdAt" timestamp);
      CREATE TABLE order_payments(id integer PRIMARY KEY,"orderId" integer,amount double precision);
      INSERT INTO clients VALUES(1,'Cliente');
      INSERT INTO order_services VALUES
        (1,1,1,'PENDING',8,'2026-01-01'),
        (2,1,1,'PENDING',9,'2099-01-01'),
        (3,2,1,'PENDING',8,'2026-01-01'),
        (4,1,1,'FINISHED',8,'2026-01-01');
      INSERT INTO item_estoques VALUES(1,1,'Tela','T',10,5,true),(2,2,'Peça','P',0,5,true),(3,1,'Inativo','I',0,5,false);
      INSERT INTO reserva_estoques VALUES(1,1,'PENDING',6);
      INSERT INTO invoices VALUES(1,1,'FAT-1',1,'2000-01-01','2000-02-01',100,'emitida',NULL);
    `);
    const scopes = [];
    let nextEnd = new Date("2026-11-14T12:00:00Z");
    const db = {
      $queryRaw: async query => (await pg.query(query.text, query.values)).rows,
      tenant: { findMany: async ({ where }) => {
        scopes.push(where);
        return [{ id: 2, currentPeriodEnd: where.OR[0].currentPeriodEnd.lt ? new Date("2026-11-01") : nextEnd }];
      } },
    };
    const svc = createService(db);
    const now = new Date("2026-11-11T12:00:00Z");
    const near = { trialEndsAt: new Date("2026-11-14T12:00:00Z"), currentPeriodEnd: null };
    const technician = await svc.list({ id: 8, tenantId: 1, role: "TECHNICIAN" }, near, now);
    assert.deepEqual(technician.map(item => item.code), ["subscription", "orders-overdue", "orders-pending", "low-stock"]);
    assert.match(technician.find(item => item.code === "orders-pending").description, /^1 ordem /);
    assert.match(technician.find(item => item.code === "orders-pending").href, /assignedTo=8$/);
    assert.equal(scopes.length, 0);

    const admin = await svc.list({ id: 8, tenantId: 1, role: "ADMIN" }, near, now);
    assert.deepEqual(scopes, [
      { ...periods.billingOverdue(now), id: { not: 1 } }, { ...periods.expiring(now), id: { not: 1 } },
    ]);
    assert.ok(admin.some(item => item.code === "overdue-invoices"));
    assert.ok(admin.some(item => item.href === "/admin?status=expiring"));
    assert.match(admin.find(item => item.code === "orders-pending").description, /^2 ordens /);
    const other = await svc.list({ id: 8, tenantId: 2, role: "ADMIN" }, {
      ...near, currentPeriodEnd: new Date("2026-12-01"),
    }, now);
    assert.deepEqual(other.map(item => item.code), ["orders-overdue", "orders-pending", "low-stock"]);
    assert.equal(scopes.length, 2);
    nextEnd = new Date("2026-11-15T12:00:00Z");
    const changed = await svc.list({ id: 8, tenantId: 1, role: "ADMIN" }, near, now);
    const revision = rows => rows.find(item => item.code === "platform-expiring").revision;
    assert.notEqual(revision(admin), revision(changed));
    const inTrial = await svc.list({ id: 8, tenantId: 2, role: "ADMIN" }, {
      trialEndsAt: new Date("2026-12-01"), currentPeriodEnd: new Date("2026-11-10"),
    }, now);
    assert.equal(inTrial.find(item => item.code === "subscription")?.severity, "error");
    await pg.exec("UPDATE reserva_estoques SET status='CANCELLED'");
    const updated = await svc.list({ id: 8, tenantId: 1, role: "TECHNICIAN" }, near, now);
    assert.ok(!updated.some(item => item.code === "low-stock"));
  } finally {
    await pg.close();
  }
});
