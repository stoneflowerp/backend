const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { createService } = require("../src/modules/quotes/service");
const { orderAmounts } = require("../src/modules/finances/orderAmounts");
const { pdf } = require("../src/modules/quotes/documents");
const d = require("../src/modules/quotes/domain");

const user = { tenantId: 7, id: 2, role: "ADMIN" };
const now = new Date("2026-11-11T13:00:00Z");
function fixture(status = "APROVADO", available = 4) {
  let state = {
    quote: {
      id: 1, tenantId: 7, number: 1, revision: 1, status, clientId: 8, equipmentId: 9,
      technicianId: 2, orderId: 10, validUntil: new Date(+now + 86400000), totalCents: 2201,
      approvedCents: status === "APROVADO" ? 2201 : null, discountCents: 100, surchargeCents: 1,
      internalNotes: "Dados internos", archivedAt: null,
    },
    items: [
      { id: 1, type: "SERVICE", serviceId: 1, description: "Mão de obra", quantity: 1, unitCents: 1200, totalCents: 1200, costCents: 400, accepted: true },
      { id: 2, type: "PART", partId: 1, description: "Tela", quantity: 2, unitCents: 600, totalCents: 1100, costCents: 200, optional: true, accepted: true },
    ],
    order: { id: 10, tenantId: 7, clientId: 8, equipmentId: 9, status: "OPEN", _count: {} },
    events: [], services: [], reserves: [], forecasts: [], links: [],
  };
  const quote = () => ({ ...state.quote, items: structuredClone(state.items) });
  const stock = { id: 1, tenantId: 7, quantidade: available, ativo: true };
  const db = {
    $queryRaw: async () => [],
    quote: {
      findFirst: async ({ where }) => where.appliedToOrder || where.tenantId !== state.quote.tenantId ? null : quote(),
      findMany: async ({ where }) => state.quote.status === where.status && state.quote.validUntil <= where.validUntil.lte ? [quote()] : [],
      update: async ({ data }) => { Object.assign(state.quote, data); return quote(); },
    },
    quoteEvent: { create: async ({ data }) => state.events.push(data) },
    quoteLink: {
      create: async ({ data }) => state.links.push(data),
      findUnique: async ({ where }) => {
        const link = state.links.find(link => link.tokenHash === where.tokenHash);
        return link && { ...link, quote: state.quote };
      },
    },
    quoteItem: {
      updateMany: async ({ where, data }) => {
        for (const item of state.items) if (!where.id || where.id.in.includes(item.id)) Object.assign(item, data);
      },
    },
    orderService: { findFirst: async () => state.order },
    orderServiceItem: { create: async ({ data }) => state.services.push(data) },
    service: { findFirst: async () => ({ id: 1 }) },
    itemEstoque: { findFirst: async () => stock },
    reservaEstoque: {
      aggregate: async () => ({ _sum: { quantidade: state.reserves.reduce((sum, row) => sum + row.quantidade, 0) } }),
      create: async ({ data }) => { state.reserves.push(data); return data; },
    },
    quoteForecast: { createMany: async ({ data }) => state.forecasts.push(...data) },
    tenant: { findUnique: async () => ({ companyName: "Assistência de teste" }) },
    client: { findFirst: async () => ({ name: "Cliente fictício", email: "cliente@example.com" }) },
    equipment: { findFirst: async () => ({ name: "Celular", imei: "privado" }) },
    user: { findFirst: async () => ({ name: "Técnico" }) },
    $transaction: async fn => {
      const before = structuredClone(state);
      try { return await fn(db); } catch (error) { state = before; throw error; }
    },
  };
  return { service: createService(db, () => new Date(now)), state: () => state, stock };
}
test("quote totals use exact integer cents and decisions include only selected optional items", () => {
  const service = d.item({ type: "SERVICE", serviceId: 1, description: "Serviço", quantity: 3, unitCents: 333, discountBps: 1000 });
  assert.equal(service.totalCents, 899);
  const part = { ...d.item({ type: "PART", partId: 1, description: "Peça", quantity: 2, unitCents: 150, discountCents: 1 }), id: 2, optional: true };
  assert.deepEqual(d.totals([service, part], 99, 10), { subtotalCents: 1198, totalCents: 1109 });
  assert.equal(d.approval({ items: [{ ...service, id: 1 }, part], discountCents: 99, surchargeCents: 10 }, []).totalCents, 810);
  assert.throws(() => d.approval({ items: [part], discountCents: 0, surchargeCents: 0 }, [9]));
  assert.throws(() => d.item({ ...part, unitCents: 2.99 }));
});
test("only valid transitions and roles are allowed", async () => {
  assert.throws(() => d.transition("RASCUNHO", "APROVADO"), { status: 409 });
  assert.throws(() => d.transition("CONVERTIDO_EM_OS", "CANCELADO"), { status: 409 });
  assert.equal(d.can({ role: "SALES" }, "manage"), false);
  const f = fixture();
  await assert.rejects(f.service.convert({ ...user, role: "TECHNICIAN" }, 1, {}), { status: 403 });
  await assert.rejects(f.service.convert({ ...user, tenantId: 8 }, 1, {}), { status: 404 });
});
test("links are hashed, public response omits sensitive fields and approval records audit", async () => {
  const f = fixture("RASCUNHO");
  const { token } = await f.service.send(user, 1, "LINK");
  assert.equal(token.length, 43);
  assert.equal(f.state().links[0].tokenHash, createHash("sha256").update(token).digest("hex"));
  const publicQuote = await f.service.getPublic(token);
  assert.equal(publicQuote.internalNotes, undefined);
  assert.equal(publicQuote.items[0].costCents, undefined);
  assert.equal(publicQuote.equipment.imei, undefined);
  assert.equal(publicQuote.client, undefined);
  const approved = await f.service.decidePublic(token, { approved: true, optionalIds: [] }, { ip: "192.0.2.4", userAgent: "Test" });
  assert.equal(approved.approvedCents, 1101);
  assert.equal(approved.items[1].accepted, false);
  assert.equal(f.state().events.at(-1).ip, "192.0.2.4");
  assert.deepEqual(f.state().events.at(-1).next.acceptedIds, [1]);
  await assert.rejects(f.service.decidePublic(token, { approved: false }, {}), { status: 409 });
});
test("scheduler expires sent quotes once and closes public access", async () => {
  const f = fixture("RASCUNHO");
  const { token } = await f.service.send(user, 1, "LINK");
  f.state().quote.validUntil = now;
  assert.equal(await f.service.expireDue(), 1);
  assert.equal(await f.service.expireDue(), 0);
  assert.equal(f.state().quote.status, "EXPIRADO");
  assert.equal(f.state().events.at(-1).previous.status, "ENVIADO");
  await assert.rejects(f.service.getPublic(token), { status: 404 });
});
test("conversion reserves available stock without consuming it and records balanced forecast", async () => {
  const f = fixture();
  const input = { forecast: { installments: 3, firstDueDate: "2026-12-10", method: "PIX" } };
  assert.deepEqual(await f.service.convert(user, 1, input), { orderId: 10, applied: true });
  assert.deepEqual(await f.service.convert(user, 1, input), { orderId: 10, applied: true });
  assert.equal(f.state().services[0].totalPrice, 12);
  assert.equal(f.state().reserves.length, 1);
  assert.equal(f.state().reserves[0].status, "PENDING");
  assert.equal(f.state().reserves[0].quantidade, 2);
  assert.equal(f.stock.quantidade, 4);
  assert.deepEqual(f.state().forecasts.map(row => row.amountCents), [734, 734, 733]);
});
test("conversion rolls back on low stock and requires explicit approval to link a populated OS", async () => {
  const f = fixture("APROVADO", 1);
  await assert.rejects(f.service.convert(user, 1, {}), /Saldo insuficiente para Tela/);
  assert.equal(f.state().services.length, 0);
  assert.equal(f.state().quote.status, "APROVADO");
  f.state().order._count = { serviceItems: 1 };
  await assert.rejects(f.service.convert(user, 1, {}), /Confirme o vínculo/);
  assert.deepEqual(await f.service.convert(user, 1, { linkOnly: true }), { orderId: 10, applied: false });
  assert.equal(f.state().reserves.length, 0);
  await assert.rejects(f.service.convert(user, 1, { applyAfterReview: true }), /ainda possui lançamentos/);
  f.state().order._count = {};
  f.stock.quantidade = 3;
  assert.deepEqual(await f.service.convert(user, 1, { applyAfterReview: true }), { orderId: 10, applied: true });
  assert.equal(f.state().reserves.length, 1);
});
test("OS billing keeps the accepted item prices and requires matching part consumption", () => {
  const order = {
    serviceItems: [], expenses: [], billingValue: 999,
    orderParts: [{ itemId: 1, quantidade: 2, item: { nome: "Tela", precoVenda: 999 } }],
    quotes: [{ discountCents: 100, surchargeCents: 1, items: fixture().state().items }],
  };
  assert.equal(orderAmounts(order).total, 22.01);
  order.orderParts[0].quantidade = 1;
  assert.equal(orderAmounts(order).usageMismatch, true);
});
test("quote PDF is downloadable and can render optional items", async () => {
  const file = await pdf({
    ...fixture().state().quote, items: fixture().state().items, issuedAt: now, numberLabel: "ORC-000001",
    reportedIssue: "Tela quebrada", diagnosis: "Troca de tela", executionDays: 3, warrantyDays: 90,
  });
  assert.match(file.toString("ascii", 0, 8), /^%PDF-/);
});
