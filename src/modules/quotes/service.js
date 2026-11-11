const { createHash, randomBytes } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const { id, fail, method } = require("../finances/domain");
const stock = require("../inventory/service");
const orders = require("../orderServices/service");
const finance = require("../finances/service");
const d = require("./domain");

const prisma = new PrismaClient();
const key = "QUOTE_SETTINGS";
const withItems = { items: { orderBy: { id: "asc" } } };
const numberLabel = number => "ORC-" + String(number).padStart(6, "0");
const hash = token => createHash("sha256").update(token).digest("hex");
const json = value => JSON.parse(JSON.stringify(value));
const minus = (row, keys) => Object.fromEntries(Object.entries(row).filter(([name]) => !keys.includes(name)));
const endDate = (now, days) => new Date(now.getTime() + days * 86400000);
const fields = ["reportedIssue", "diagnosis", "accessories", "condition", "serial", "internalNotes", "customerNotes"];
function createService(db = prisma, clock = () => new Date()) {
  const inventory = stock.createService(db);
  const os = orders.createService(db);
  const billing = finance.createService(db);
  async function settings(tenantId, tx = db) {
    const row = await tx.systemSetting.findUnique({ where: { tenantId_key: { tenantId, key } } });
    return { ...d.defaults, ...(row ? JSON.parse(row.value) : {}) };
  }
  async function saveSettings(user, input) {
    d.requirePermission(user, "manage");
    const { tenantId } = user;
    const data = {
      validityDays: d.integer(input.validityDays, "Validade", 1, 365),
      warrantyDays: d.integer(input.warrantyDays, "Garantia", 0, 3650),
      diagnosticCents: d.integer(input.diagnosticCents, "Taxa de diagnóstico"),
      discountLimitBps: d.integer(input.discountLimitBps, "Limite de desconto", 0, 10000),
      terms: d.text(input.terms, "Termos", 12000) ?? "",
      logoUrl: d.text(input.logoUrl, "Logo", 85000) ?? "",
    };
    if (data.logoUrl && !/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/i.test(data.logoUrl))
      fail("Informe a imagem PNG ou JPEG em base64");
    const value = JSON.stringify(data);
    await db.systemSetting.upsert({
      where: { tenantId_key: { tenantId, key } },
      create: { tenantId, key, value }, update: { value },
    });
    return data;
  }
  async function event(tx, quoteId, action, user, details = {}) {
    return tx.quoteEvent.create({ data: { quoteId, action, actorId: user?.id, ...details } });
  }
  async function get(tx, tenantId, quoteId, lock = false, includeArchived = false) {
    if (lock) await tx.$queryRaw`SELECT id FROM quotes WHERE id=${id(quoteId)} AND "tenantId"=${tenantId} FOR UPDATE`;
    const row = await tx.quote.findFirst({ where: { id: id(quoteId), tenantId, ...(includeArchived ? {} : { archivedAt: null }) }, include: withItems });
    if (!row) fail("Orçamento não encontrado", 404);
    return row;
  }
  async function status(tx, quote, next, user, extra = {}, audit = {}) {
    d.transition(quote.status, next);
    const result = await tx.quote.update({ where: { id: quote.id }, data: { status: next, ...extra }, include: withItems });
    await event(tx, quote.id, "STATUS", user, { previous: { status: quote.status }, next: { status: next, ...json(extra) }, ...audit });
    return result;
  }
  async function expire(tx, quote, now) {
    return quote.status === "ENVIADO" && quote.validUntil <= now
      ? status(tx, quote, "EXPIRADO", null, {}, { reason: "Validade encerrada" })
      : quote;
  }
  async function expireDue() {
    const now = clock();
    const candidates = await db.quote.findMany({
      where: { status: "ENVIADO", validUntil: { lte: now }, archivedAt: null },
      select: { id: true, tenantId: true }, take: 200, orderBy: { validUntil: "asc" },
    });
    for (const row of candidates)
      await db.$transaction(async tx => expire(tx, await get(tx, row.tenantId, row.id, true), now));
    return candidates.length;
  }
  async function validate(tx, user, raw, current) {
    const tenantId = user.tenantId;
    const cfg = await settings(tenantId, tx);
    const clientId = id(raw.clientId);
    const equipmentId = id(raw.equipmentId);
    const technicianId = raw.technicianId == null ? null : id(raw.technicianId);
    const orderId = raw.orderId == null ? null : id(raw.orderId);
    const [equipment, technician, order, client] = await Promise.all([
      tx.equipment.findFirst({ where: { id: equipmentId, tenantId, clientId } }),
      technicianId && tx.user.findFirst({ where: { id: technicianId, tenantId, role: "TECHNICIAN" } }),
      orderId && tx.orderService.findFirst({ where: { id: orderId, tenantId, clientId } }),
      tx.client.findFirst({ where: { id: clientId, tenantId, status: "ATIVO" }, select: { name: true } }),
    ]);
    if (!client || !equipment || (technicianId && !technician) || (orderId && (!order || order.equipmentId !== equipmentId)))
      fail("Confira cliente, aparelho, técnico e OS da empresa");
    if (user.role === "TECHNICIAN" && technicianId !== user.id) fail("Escolha seu usuário como responsável", 403);
    if (!Array.isArray(raw.items) || raw.items.length < 1 || raw.items.length > 60) fail("Informe de 1 a 60 itens");
    const items = [];
    const warnings = [];
    const seen = new Set();
    for (const source of raw.items) {
      const row = d.item(source);
      const isPart = row.type === "PART";
      const catalogId = isPart ? row.partId : row.serviceId;
      const catalog = isPart
        ? await tx.itemEstoque.findFirst({ where: { id: catalogId, tenantId, ativo: true } })
        : await tx.service.findFirst({ where: { id: catalogId, tenantId, active: true } });
      if (!catalog) fail("Item do catálogo indisponível");
      const identity = row.type + catalogId;
      if (seen.has(identity)) fail("Agrupe itens iguais em uma única linha");
      seen.add(identity);
      if (isPart && row.quantity > await inventory.available(tx, catalog))
        warnings.push("Saldo insuficiente para " + catalog.nome);
      const previous = current?.items.find(i => i.type === row.type && i.partId === row.partId && i.serviceId === row.serviceId);
      row.costCents = d.can(user, "manage") && source.costCents !== undefined
        ? (source.costCents === null ? null : d.integer(source.costCents, "Custo")) : (previous?.costCents ?? null);
      items.push(row);
    }
    const required = items.filter(row => !row.optional);
    const requiredNet = required.reduce((sum, row) => sum + row.totalCents, 0);
    const discountCents = d.discount(raw, requiredNet);
    const surchargeCents = d.integer(raw.surchargeCents ?? 0, "Acréscimos");
    const gross = items.reduce((sum, row) => sum + row.quantity * row.unitCents, 0);
    const reductions = items.reduce((sum, row) => sum + row.discountCents, discountCents);
    const requiredGross = required.reduce((sum, row) => sum + row.quantity * row.unitCents, 0);
    const requiredReductions = required.reduce((sum, row) => sum + row.discountCents, discountCents);
    const overLimit = (gross && reductions * 10000 > gross * cfg.discountLimitBps) ||
      (requiredGross && requiredReductions * 10000 > requiredGross * cfg.discountLimitBps) ||
      items.some(row => row.discountCents * 10000 > row.quantity * row.unitCents * cfg.discountLimitBps);
    if (overLimit && !d.can(user, "manage")) fail("O desconto exige permissão de gerente", 403);
    const now = clock();
    const validUntil = d.validThrough(raw.validUntil || d.saoPauloDay(endDate(now, cfg.validityDays)));
    if (validUntil <= now) fail("A validade precisa estar no futuro");
    return { items, warnings, data: {
      clientId, equipmentId, technicianId, orderId, validUntil,
      customerSnapshot: { name: client.name, equipment: {
        name: equipment.name, brand: equipment.brand, model: equipment.model,
      } },
      ...Object.fromEntries(fields.map(field => [field, d.text(raw[field], field, 4000, ["reportedIssue", "diagnosis"].includes(field))])),
      serial: d.text(raw.serial, "Série", 100) ?? equipment.imei,
      terms: current?.terms ?? cfg.terms,
      diagnosticCents: current?.diagnosticCents ?? cfg.diagnosticCents,
      executionDays: d.integer(raw.executionDays ?? 0, "Prazo", 0, 3650),
      warrantyDays: d.integer(raw.warrantyDays ?? cfg.warrantyDays, "Garantia", 0, 3650),
      discountCents, surchargeCents, ...d.totals(items, discountCents, surchargeCents),
    } };
  }
  function privateView(row, user) {
    const manage = d.can(user, "manage");
    const items = row.items.map(item => manage ? item : minus(item, ["costCents"]));
    const selected = row.items.filter(item => item.accepted !== false);
    const marginCents = manage && selected.every(item => item.costCents != null)
      ? (row.approvedCents ?? row.totalCents) - selected.reduce((sum, item) => sum + item.quantity * item.costCents, 0)
      : null;
    return { ...row, items, numberLabel: numberLabel(row.number), ...(manage && { marginCents }) };
  }
  function scope(user) {
    return { tenantId: user.tenantId, archivedAt: null, ...(user.role === "TECHNICIAN" && { technicianId: user.id }) };
  }
  function scopeRow(user, row) {
    if (user.role === "TECHNICIAN" && row.technicianId !== user.id) fail("Orçamento não encontrado", 404);
  }
  async function save(user, raw, quoteId) {
    d.requirePermission(user, "edit");
    return db.$transaction(async tx => {
      const current = quoteId ? await get(tx, user.tenantId, quoteId, true) : null;
      if (current) scopeRow(user, current);
      if (current && current.status !== "RASCUNHO") fail("Edite uma nova revisão", 409);
      const { data, items, warnings } = await validate(tx, user, raw, current);
      let quote;
      if (current) {
        await tx.quoteItem.deleteMany({ where: { quoteId: current.id } });
        quote = await tx.quote.update({ where: { id: current.id }, data: { ...data, items: { create: items } }, include: withItems });
      } else {
        await tx.$queryRaw`SELECT id FROM tenants WHERE id=${user.tenantId} FOR UPDATE`;
        const last = await tx.quote.findFirst({ where: { tenantId: user.tenantId }, orderBy: { number: "desc" } });
        quote = await tx.quote.create({ data: { ...data, tenantId: user.tenantId, number: (last?.number ?? 0) + 1, items: { create: items } }, include: withItems });
      }
      await event(tx, quote.id, current ? "EDIT" : "CREATE", user, { ...(current && { previous: json(current) }), next: json(quote) });
      return { quote: privateView(quote, user), warnings };
    });
  }
  async function revise(user, quoteId) {
    d.requirePermission(user, "edit");
    return db.$transaction(async tx => {
      let row = await get(tx, user.tenantId, quoteId, true);
      scopeRow(user, row);
      row = await expire(tx, row, clock());
      await status(tx, row, "SUBSTITUIDO", user);
      const config = await settings(user.tenantId, tx);
      const clone = minus(row, ["id", "items", "status", "approvedCents", "approvedAt", "sentAt", "createdAt", "updatedAt", "issuedAt"]);
      const next = await tx.quote.create({
        data: { ...clone, revision: row.revision + 1, validUntil: d.validThrough(d.saoPauloDay(endDate(clock(), config.validityDays))),
          items: { create: row.items.map(item => minus(item, ["id", "quoteId", "accepted"])) } },
        include: withItems,
      });
      await event(tx, next.id, "REVISION", user, { previous: { quoteId: row.id, revision: row.revision }, next: { revision: next.revision } });
      return privateView(next, user);
    });
  }
  async function send(user, quoteId, channel) {
    d.requirePermission(user, "decide");
    if (!["LINK", "WHATSAPP", "EMAIL"].includes(channel)) fail("Canal inválido");
    return db.$transaction(async tx => {
      let quote = await get(tx, user.tenantId, quoteId, true);
      const now = clock();
      if (quote.validUntil <= now) fail("Validade encerrada. Crie uma revisão.", 409);
      if (quote.status === "RASCUNHO") quote = await status(tx, quote, "ENVIADO", user, { sentAt: now });
      if (quote.status !== "ENVIADO") fail("Orçamento indisponível para envio", 409);
      const token = randomBytes(32).toString("base64url");
      await tx.quoteLink.create({ data: { quoteId: quote.id, tokenHash: hash(token), expiresAt: quote.validUntil } });
      await event(tx, quote.id, "LINK_CREATED", user, { channel });
      return { quote, token };
    });
  }
  async function decide(tx, quote, user, raw, audit) {
    const now = clock();
    if (quote.validUntil <= now) fail("Orçamento expirado", 409);
    if (typeof raw.approved !== "boolean") fail("Decisão inválida");
    const target = raw.approved ? "APROVADO" : "REPROVADO";
    d.transition(quote.status, target);
    let extra = {};
    if (raw.approved) {
      const accepted = d.approval(quote, raw.optionalIds ?? []);
      const acceptedIds = accepted.selected.map(row => row.id);
      await tx.quoteItem.updateMany({ where: { quoteId: quote.id }, data: { accepted: false } });
      await tx.quoteItem.updateMany({ where: { id: { in: acceptedIds }, quoteId: quote.id }, data: { accepted: true } });
      extra = { approvedAt: now, approvedCents: accepted.totalCents };
      audit.next = { status: target, ...json(extra), acceptedIds };
    }
    return status(tx, quote, target, user, extra, audit);
  }
  async function manual(user, quoteId, raw) {
    d.requirePermission(user, "decide");
    if (!["PRESENCIAL", "TELEFONE", "WHATSAPP"].includes(raw.channel)) fail("Informe o canal da decisão");
    const reason = d.text(raw.reason, "Observação", 2000, true);
    return db.$transaction(async tx => privateView(await decide(tx,
      await get(tx, user.tenantId, quoteId, true), user, raw, { reason, channel: raw.channel }), user));
  }
  async function publicLink(tx, token) {
    if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) fail("Link indisponível", 404);
    const link = await tx.quoteLink.findUnique({ where: { tokenHash: hash(token) }, include: { quote: true } });
    if (!link || link.expiresAt <= clock() || link.quote.archivedAt ||
        !["ENVIADO", "APROVADO", "REPROVADO", "CONVERTIDO_EM_OS"].includes(link.quote.status))
      fail("Link indisponível ou expirado", 404);
    return link.quote;
  }
  async function parties(tx, row) {
    const [company, client, equipment, technician] = await Promise.all([
      tx.tenant.findUnique({ where: { id: row.tenantId }, select: { companyName: true, companyDocument: true, companyPhone: true, companyEmail: true } }),
      tx.client.findFirst({ where: { id: row.clientId, tenantId: row.tenantId }, select: { name: true, email: true, phone: true } }),
      tx.equipment.findFirst({ where: { id: row.equipmentId, tenantId: row.tenantId }, select: { name: true, brand: true, model: true, imei: true } }),
      row.technicianId ? tx.user.findFirst({ where: { id: row.technicianId, tenantId: row.tenantId }, select: { name: true } }) : null,
    ]);
    return {
      company,
      client: row.customerSnapshot ? { ...client, name: row.customerSnapshot.name } : client,
      equipment: row.customerSnapshot?.equipment ?? equipment,
      technician,
    };
  }
  async function publicView(row, tx = db) {
    const p = await parties(tx, row);
    return {
      numberLabel: numberLabel(row.number), revision: row.revision, status: row.status,
      company: p.company, equipment: p.equipment && minus(p.equipment, ["imei"]),
      reportedIssue: row.reportedIssue, diagnosis: row.diagnosis, accessories: row.accessories,
      condition: row.condition, customerNotes: row.customerNotes, terms: row.terms,
      issuedAt: row.issuedAt, validUntil: row.validUntil, executionDays: row.executionDays, warrantyDays: row.warrantyDays,
      subtotalCents: row.subtotalCents, discountCents: row.discountCents, surchargeCents: row.surchargeCents,
      totalCents: row.totalCents, approvedCents: row.approvedCents, diagnosticCents: row.diagnosticCents,
      items: row.items.map(item => minus(item, ["costCents", "partId", "serviceId", "quoteId"])),
    };
  }
  async function getPublic(token) {
    const link = await publicLink(db, token);
    const row = await get(db, link.tenantId, link.id);
    if (!["ENVIADO", "APROVADO", "REPROVADO", "CONVERTIDO_EM_OS"].includes(row.status))
      fail("Link indisponível ou expirado", 404);
    return publicView(row);
  }
  async function decidePublic(token, raw, audit) {
    return db.$transaction(async tx => {
      const link = await publicLink(tx, token);
      const row = await get(tx, link.tenantId, link.id, true);
      return publicView(await decide(tx, row, null, raw, { ...audit, channel: "PUBLIC_LINK" }), tx);
    });
  }
  async function detail(user, quoteId) {
    d.requirePermission(user, "view");
    let row = await get(db, user.tenantId, quoteId, false, d.can(user, "manage"));
    scopeRow(user, row);
    if (row.status === "ENVIADO" && row.validUntil <= clock())
      row = await db.$transaction(async tx => expire(tx, await get(tx, user.tenantId, quoteId, true), clock()));
    const [p, history, revisions, forecasts] = await Promise.all([
      parties(db, row),
      db.quoteEvent.findMany({ where: { quoteId: row.id }, orderBy: { id: "desc" } }),
      db.quote.findMany({ where: { ...scope(user), number: row.number }, select: { id: true, revision: true, status: true }, orderBy: { revision: "desc" } }),
      db.quoteForecast.findMany({ where: { quoteId: row.id }, orderBy: { installment: "asc" } }),
    ]);
    const redact = value => value?.items
      ? { ...value, items: value.items.map(item => minus(item, ["costCents"])) } : value;
    return { ...privateView(row, user), ...p, revisions, forecasts,
      history: history.map(e => d.can(user, "manage") ? e : { ...minus(e, ["ip", "userAgent"]), previous: redact(e.previous), next: redact(e.next) }),
    };
  }
  async function cancel(user, quoteId, input) {
    d.requirePermission(user, "cancel");
    const reason = d.text(input.reason, "Motivo", 2000, true);
    return db.$transaction(async tx => {
      const row = await get(tx, user.tenantId, quoteId, true);
      const result = await status(tx, row, "CANCELADO", user, {}, { reason });
      if (input.archive === true) {
        await tx.quote.update({ where: { id: row.id }, data: { archivedAt: clock() } });
        await event(tx, row.id, "ARCHIVE", user, { reason });
      }
      return privateView(result, user);
    });
  }
  async function applyItems(tx, user, orderId, items) {
    const services = items.filter(item => item.type === "SERVICE");
    for (const item of services) {
      if (!await tx.service.findFirst({ where: { id: item.serviceId, tenantId: user.tenantId, active: true } }))
        fail("Serviço indisponível: " + item.description, 409);
      await tx.orderServiceItem.create({ data: {
        orderServiceId: orderId, serviceId: item.serviceId, quantity: item.quantity,
        unitPrice: item.unitCents / 100, totalPrice: item.totalCents / 100,
      } });
    }
    for (const item of items.filter(item => item.type === "PART").sort((a,b) => a.partId - b.partId)) {
      const stockItem = await inventory.lockItem(tx, user.tenantId, item.partId);
      if (await inventory.available(tx, stockItem) < item.quantity) fail("Saldo insuficiente para " + item.description, 409);
      await inventory.reserve(tx, user, { osId: orderId, itemId: item.partId, quantidade: item.quantity }, { locked: true });
    }
  }
  async function convert(user, quoteId, input) {
    d.requirePermission(user, "decide");
    return db.$transaction(async tx => {
      const row = await get(tx, user.tenantId, quoteId, true);
      const reviewing = row.status === "CONVERTIDO_EM_OS" && !row.appliedToOrder && input.applyAfterReview === true;
      if (row.status === "CONVERTIDO_EM_OS" && !reviewing) return { orderId: row.orderId, applied: row.appliedToOrder };
      if (!reviewing) d.transition(row.status, "CONVERTIDO_EM_OS");
      if (reviewing && !row.orderId) fail("A OS vinculada não está disponível", 409);
      const items = row.items.filter(item => item.accepted);
      let orderId = reviewing || input.orderId === undefined ? row.orderId : input.orderId === null ? null : id(input.orderId);
      let applied = true;
      if (orderId) {
        await tx.$queryRaw`SELECT id FROM order_services WHERE id=${orderId} AND "tenantId"=${user.tenantId} FOR UPDATE`;
        const target = await tx.orderService.findFirst({
          where: { id: orderId, tenantId: user.tenantId, clientId: row.clientId, equipmentId: row.equipmentId },
          include: { _count: { select: { serviceItems: true, reservaEstoques: true, orderParts: true, invoices: true, orderInvoices: true, orderPayments: true } } },
        });
        if (!target || ["CANCELED", "FINISHED"].includes(target.status)) fail("Selecione uma OS aberta deste cliente e aparelho", 409);
        const prior = await tx.quote.findFirst({ where: { tenantId: user.tenantId, orderId, appliedToOrder: true } });
        applied = !prior && !target.billingValue && !Object.values(target._count).some(Boolean);
        if (!applied && reviewing) fail("A OS ainda possui lançamentos que impedem a aplicação dos itens", 409);
        if (!applied && input.linkOnly !== true)
          fail("A OS já possui lançamentos. Confirme o vínculo sem aplicar os itens.", 409);
      } else {
        const order = await os.create(user, {
          clientId: row.clientId, equipmentId: row.equipmentId, equipmentIds: [row.equipmentId], assignedTo: row.technicianId,
          description: row.reportedIssue + "\n\nDiagnóstico: " + row.diagnosis, entryCondition: row.condition,
        }, tx);
        orderId = order.id;
      }
      if (applied) await applyItems(tx, user, orderId, items);
      if (reviewing) {
        await tx.quote.update({ where: { id: row.id }, data: { appliedToOrder: true } });
        await event(tx, row.id, "APPLY_ITEMS", user, { previous: { appliedToOrder: false }, next: { appliedToOrder: true, orderId } });
        return { orderId, applied: true };
      }
      const forecast = input.forecast;
      if (forecast) {
        const count = d.integer(forecast.installments, "Parcelas", 1, 24);
        const first = d.dateOnly(forecast.firstDueDate);
        const interval = d.integer(forecast.intervalDays ?? 30, "Intervalo", 1, 365);
        const paymentMethod = method(forecast.method);
        if (row.approvedCents < count) fail("Valor insuficiente para dividir em parcelas");
        const base = Math.floor(row.approvedCents / count);
        await tx.quoteForecast.createMany({ data: Array.from({ length: count }, (_, index) => ({
          quoteId: row.id, kind: "FORECAST", installment: index + 1, dueDate: endDate(first, index * interval),
          amountCents: base + Number(index < row.approvedCents % count), method: paymentMethod,
        })) });
        await event(tx, row.id, "FORECAST", user, { next: { installments: count, firstDueDate: first.toISOString(), intervalDays: interval, paymentMethod } });
      }
      await status(tx, row, "CONVERTIDO_EM_OS", user, { orderId, appliedToOrder: applied });
      return { orderId, applied };
    });
  }
  async function chargeDiagnostic(user, quoteId, input) {
    d.requirePermission(user, "decide");
    return db.$transaction(async tx => {
      const row = await get(tx, user.tenantId, quoteId, true);
      if (row.status !== "REPROVADO" || row.diagnosticCents <= 0) fail("Taxa de diagnóstico indisponível", 409);
      const previous = await tx.quoteForecast.findFirst({ where: { quoteId: row.id, kind: "DIAGNOSTIC" } });
      if (previous) return { invoiceId: previous.invoiceId };
      const order = await os.create(user, {
        clientId: row.clientId, equipmentId: row.equipmentId, assignedTo: row.technicianId,
        description: "Diagnóstico · " + numberLabel(row.number) + "\n" + row.diagnosis, billingValue: row.diagnosticCents / 100,
      }, tx);
      await os.update(user, order.id, { status: "FINISHED", report: row.diagnosis }, tx);
      const dueDate = d.dateOnly(input.dueDate);
      const invoice = await billing.create(user.tenantId, { orderServiceId: order.id, subtotal: row.diagnosticCents / 100, dueDate }, { transaction: tx });
      await tx.quoteForecast.create({ data: { quoteId: row.id, kind: "DIAGNOSTIC", installment: 1, amountCents: row.diagnosticCents, dueDate, invoiceId: invoice.id } });
      await event(tx, row.id, "DIAGNOSTIC_INVOICE", user, { next: { orderId: order.id, invoiceId: invoice.id } });
      return { invoiceId: invoice.id };
    });
  }
  return { db, scope, settings, saveSettings, save, detail, revise, send, manual, getPublic, decidePublic,
    cancel, expireDue, event, parties, publicView, privateView, get, status, convert, chargeDiagnostic };
}
module.exports = { createService, numberLabel };
