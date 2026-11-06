const { test } = require("node:test");
const assert = require("node:assert/strict");
const { PGlite } = require("@electric-sql/pglite");
test("PostgreSQL invoice pagination scopes tenant, derives receipts, allocates legacy FIFO and filters before offset", async () => {
  const pg = new PGlite();
  await pg.exec(`
 CREATE TABLE clients(id integer PRIMARY KEY,name text);
 CREATE TABLE order_services(id integer PRIMARY KEY,"tenantId" integer,"clientId" integer);
 CREATE TABLE invoices(id integer PRIMARY KEY,"tenantId" integer,"invoiceNumber" text,"orderServiceId" integer,"createdAt" timestamp,"dueDate" timestamp,total double precision,status text,"nfeStatus" text);
 CREATE TABLE payments(id integer PRIMARY KEY,"invoiceId" integer,amount double precision);
 CREATE TABLE order_invoices(id integer PRIMARY KEY,"orderId" integer,amount double precision,"issueDate" timestamp,"createdAt" timestamp);
 CREATE TABLE order_payments(id integer PRIMARY KEY,"orderId" integer,amount double precision);
 INSERT INTO clients VALUES(1,'Cliente local'),(2,'Outra empresa');
 INSERT INTO order_services VALUES(1,1,1),(2,2,2),(3,1,1),(4,1,1);
 INSERT INTO invoices VALUES(1,1,'FAT-1',1,'2026-01-01','2099-01-01',100,'emitida',NULL),(2,2,'FAT-2',2,'2026-01-02','2099-01-01',900,'emitida',NULL),(3,1,'FAT-3',3,'2026-01-03','2000-01-01',50,'emitida',NULL);
 INSERT INTO payments VALUES(1,1,30),(2,2,900);
 INSERT INTO order_invoices VALUES(10,4,100,'2026-01-04','2026-01-04'),(11,4,60,'2026-01-05','2026-01-05');
 INSERT INTO order_payments VALUES(1,4,120);
 `);
  const service = require("../src/modules/finances/service");
  const original = service.db.$queryRaw;
  service.db.$queryRaw = async (query) =>
    (await pg.query(query.text, query.values)).rows;
  const handler = require("../src/modules/finances/pagedInvoices");
  const request = async (query) => {
    let body,
      code = 200;
    await handler(
      { user: { tenantId: 1 }, query },
      {
        status(status) {
          code = status;
          return this;
        },
        json(value) {
          body = value;
          return this;
        },
      },
    );
    assert.equal(code, 200, JSON.stringify(body));
    return body;
  };
  try {
    let result = await request({ offset: "0", limit: "2" });
    assert.equal(result.pagination.total, 4);
    assert.equal(result.data.length, 2);
    assert.ok(result.data.every((i) => i.invoiceNumber !== "FAT-2"));
    assert.equal(result.data[0].id, -11);
    assert.equal(result.data[0].amountPaid, 20);
    assert.equal(result.data[1].amountPaid, 100);
    result = await request({ offset: "2", limit: "2" });
    assert.equal(result.data.length, 2);
    assert.equal(result.pagination.hasNextPage, false);
    result = await request({
      status: "pago_parcial",
      offset: "0",
      limit: "25",
    });
    assert.equal(result.pagination.total, 2);
    assert.deepEqual(
      result.data.map((i) => i.amountPaid),
      [20, 30],
    );
    result = await request({ status: "vencida" });
    assert.equal(result.data.length, 1);
    assert.equal(result.data[0].invoiceNumber, "FAT-3");
    result = await request({ search: "LEG-" });
    assert.equal(result.pagination.total, 2);
    result = await request({ search: "' OR true --" });
    assert.equal(result.pagination.total, 0);
  } finally {
    service.db.$queryRaw = original;
    await pg.close();
  }
});
test("PostgreSQL low stock includes pending reservations but never subtracts effective consumption twice", async () => {
  const pg = new PGlite();
  await pg.exec(`
 CREATE TABLE item_estoques(id integer PRIMARY KEY,"tenantId" integer,nome text,sku text,quantidade integer,"estoqueMinimo" integer,ativo boolean);
 CREATE TABLE reserva_estoques(id integer PRIMARY KEY,"itemId" integer,status text,quantidade integer);
 INSERT INTO item_estoques VALUES(1,1,'Peça','SKU-1',10,5,true),(2,1,'Normal','SKU-2',10,5,true),(3,2,'Outra empresa','SKU-3',0,5,true);
 INSERT INTO reserva_estoques VALUES(1,1,'PENDING',6),(2,2,'EFFECTIVE',8);
 `);
  const service = require("../src/modules/inventory/service"),
    original = service.db.$queryRaw;
  service.db.$queryRaw = async (query) =>
    (await pg.query(query.text, query.values)).rows;
  try {
    let body,
      status = 200;
    await require("../src/modules/inventory/lowStock")(
      { user: { tenantId: 1 }, query: { offset: "0", limit: "10" } },
      {
        status(code) {
          status = code;
          return this;
        },
        json(value) {
          body = value;
          return this;
        },
      },
    );
    assert.equal(status, 200, JSON.stringify(body));
    assert.equal(body.pagination.total, 1);
    assert.equal(body.data[0].id, 1);
    assert.equal(body.data[0].quantidade, 10);
    assert.equal(body.data[0].reservado, 6);
    assert.equal(body.data[0].disponivel, 4);
  } finally {
    service.db.$queryRaw = original;
    await pg.close();
  }
});
