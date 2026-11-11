const express = require("express");
const { authenticate } = require("../modules/auth/middleware/middleware");
const { handler } = require("../modules/finances/invoiceController");
const { fail, id } = require("../modules/finances/domain");
const { pagination } = require("../utils/pagination");
const d = require("../modules/quotes/domain");
const { createService, numberLabel } = require("../modules/quotes/service");
const documents = require("../modules/quotes/documents");

const service = createService();
const db = service.db;
const router = express.Router();
const publicRouter = express.Router();
const statuses = ["RASCUNHO", "ENVIADO", "APROVADO", "REPROVADO", "EXPIRADO", "CANCELADO", "CONVERTIDO_EM_OS", "SUBSTITUIDO"];
const cacheControl = (_req, res, next) => {
  res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  next();
};
router.use(authenticate, cacheControl);
publicRouter.use(cacheControl);
const requests = new Map();
publicRouter.use((req, res, next) => {
  const now = Date.now();
  const fingerprint = req.ip;
  if (requests.size >= 2048) {
    for (const [key, entry] of requests) if (entry.expires <= now) requests.delete(key);
    if (requests.size >= 2048 && !requests.has(fingerprint)) return res.status(429).json({ error: "Tente novamente em instantes" });
  }
  const entry = requests.get(fingerprint);
  const current = entry?.expires > now ? entry : { count: 0, expires: now + 60000 };
  requests.set(fingerprint, current);
  if (++current.count > 90) return res.status(429).json({ error: "Tente novamente em instantes" });
  next();
});
const publicHandler = fn => async (req, res) => {
  try { await fn(req, res); }
  catch (error) {
    if (!error.status) console.error("Falha ao acessar orçamento público", error.code ?? error.name);
    res.status(error.status ?? 500).json({ error: error.status ? error.message : "Não foi possível consultar a proposta." });
  }
};
publicRouter.get("/:token", publicHandler(async (req, res) => res.json(await service.getPublic(req.params.token))));
publicRouter.post("/:token/decision", publicHandler(async (req, res) => {
  res.json(await service.decidePublic(req.params.token, req.body, {
    ip: req.ip?.slice(0, 128), userAgent: req.get("user-agent")?.slice(0, 512),
  }));
}));
async function whereFor(user, query) {
  d.requirePermission(user, "view");
  const where = service.scope(user);
  if (query.archived === "true") {
    d.requirePermission(user, "manage");
    where.archivedAt = { not: null };
  }
  if (query.status) {
    if (!statuses.includes(query.status)) fail("Status inválido");
    where.status = query.status;
  }
  if (query.technicianId) where.technicianId = id(query.technicianId);
  if (user.role === "TECHNICIAN") where.technicianId = user.id;
  if (query.from || query.to) where.issuedAt = {
    ...(query.from && { gte: d.dateOnly(query.from) }),
    ...(query.to && { lt: new Date(+d.dateOnly(query.to) + 86400000) }),
  };
  if (query.min || query.max) where.totalCents = {
    ...(query.min && { gte: d.integer(Number(query.min), "Valor mínimo") }),
    ...(query.max && { lte: d.integer(Number(query.max), "Valor máximo") }),
  };
  if (query.search) {
    const search = d.text(query.search, "Busca", 120, true);
    const contains = { contains: search, mode: "insensitive" };
    const [clients, equipment] = await Promise.all([
      db.client.findMany({ where: { tenantId: user.tenantId, name: contains }, select: { id: true } }),
      db.equipment.findMany({ where: { tenantId: user.tenantId, OR: ["name", "brand", "model", "imei"].map(key => ({ [key]: contains })) }, select: { id: true } }),
    ]);
    const match = /^(?:orc-)?0*(\d{1,9})$/i.exec(search);
    where.OR = [
      ...(match ? [{ number: Number(match[1]) }] : []),
      { serial: contains }, { clientId: { in: clients.map(x => x.id) } }, { equipmentId: { in: equipment.map(x => x.id) } },
    ];
  }
  return where;
}
const listSelect = { id: true, number: true, revision: true, status: true, clientId: true, equipmentId: true, technicianId: true,
  issuedAt: true, validUntil: true, totalCents: true, approvedCents: true, approvedAt: true, sentAt: true, orderId: true };
async function listed(where, options = {}) {
  const rows = await db.quote.findMany({ where, ...options, select: listSelect, orderBy: [{ issuedAt: "desc" }, { id: "desc" }] });
  const clients = await db.client.findMany({ where: { tenantId: where.tenantId, id: { in: [...new Set(rows.map(row => row.clientId))] } }, select: { id: true, name: true } });
  const names = new Map(clients.map(row => [row.id, row.name]));
  return rows.map(row => ({ ...row, numberLabel: numberLabel(row.number), clientName: names.get(row.clientId) }));
}
router.get("/", handler(async (req, res) => {
  const where = await whereFor(req.user, req.query);
  const p = pagination(req.query);
  const [data, total] = await Promise.all([listed(where, { skip: p.offset, take: p.limit }), db.quote.count({ where })]);
  res.json({ data, pagination: { ...p, total, hasNextPage: p.offset + data.length < total } });
}));
router.get("/report", handler(async (req, res) => {
  const where = await whereFor(req.user, req.query);
  const approved = await db.quote.findMany({
    where: { AND: [where, { status: { in: ["APROVADO", "CONVERTIDO_EM_OS"] } }] },
    select: { approvedCents: true, sentAt: true, approvedAt: true },
  });
  const [denied, expiring] = await Promise.all([
    db.quote.count({ where: { AND: [where, { status: "REPROVADO" }] } }),
    db.quote.count({ where: { AND: [where, { status: "ENVIADO", validUntil: { gt: new Date(), lte: new Date(Date.now() + 3 * 86400000) } }] } }),
  ]);
  const timed = approved.filter(row => row.sentAt && row.approvedAt);
  res.json({
    approved: approved.length, denied, expiring,
    approvalRate: approved.length + denied ? approved.length / (approved.length + denied) : null,
    averageTicketCents: approved.length ? Math.round(approved.reduce((sum, row) => sum + row.approvedCents, 0) / approved.length) : null,
    averageApprovalHours: timed.length ? timed.reduce((sum, row) => sum + (row.approvedAt - row.sentAt) / 3600000, 0) / timed.length : null,
  });
}));
function csvCell(value) {
  let safe = String(value ?? "");
  if (/^[\s]*[=+@-]|^[\t\r\n]/.test(safe)) safe = "'" + safe;
  return '"' + safe.replaceAll('"', '""') + '"';
}
router.get("/export.csv", handler(async (req, res) => {
  const where = await whereFor(req.user, req.query);
  const rows = await listed(where, { take: 10001 });
  if (rows.length > 10000) fail("Use filtros para exportar até 10.000 orçamentos");
  const data = [["Número", "Revisão", "Cliente", "Status", "Emissão", "Total", "Aprovado"], ...rows.map(row => [
    row.numberLabel, row.revision, row.clientName, row.status, row.issuedAt.toISOString(), documents.money(row.totalCents),
    row.approvedCents == null ? "" : documents.money(row.approvedCents),
  ])];
  res.type("text/csv").attachment("orcamentos.csv").send("\ufeff" + data.map(row => row.map(csvCell).join(";")).join("\r\n"));
}));
router.get("/settings", handler(async (req, res) => {
  d.requirePermission(req.user, "manage");
  res.json(await service.settings(req.user.tenantId));
}));
router.put("/settings", handler(async (req, res) => res.json(await service.saveSettings(req.user, req.body))));
router.post("/", handler(async (req, res) => res.status(201).json(await service.save(req.user, req.body))));
router.get("/:id", handler(async (req, res) => res.json(await service.detail(req.user, req.params.id))));
router.put("/:id", handler(async (req, res) => res.json(await service.save(req.user, req.body, req.params.id))));
router.post("/:id/revise", handler(async (req, res) => res.status(201).json(await service.revise(req.user, req.params.id))));
router.post("/:id/decision", handler(async (req, res) => res.json(await service.manual(req.user, req.params.id, req.body))));
router.post("/:id/cancel", handler(async (req, res) => res.json(await service.cancel(req.user, req.params.id, req.body))));
router.post("/:id/convert", handler(async (req, res) => res.json(await service.convert(req.user, req.params.id, req.body))));
router.post("/:id/diagnostic", handler(async (req, res) => res.json(await service.chargeDiagnostic(req.user, req.params.id, req.body))));
router.get("/:id/pdf", handler(async (req, res) => {
  const quote = await service.detail(req.user, req.params.id);
  const cfg = await service.settings(req.user.tenantId);
  res.type("application/pdf").attachment(`${quote.numberLabel}-v${quote.revision}.pdf`).send(await documents.pdf(quote, cfg.logoUrl));
}));
router.post("/:id/send", handler(async (req, res) => {
  d.requirePermission(req.user, "decide");
  const origin = process.env.QUOTE_PUBLIC_ORIGIN;
  const parsed = URL.canParse(origin ?? "") && new URL(origin);
  if (!parsed || parsed.href !== parsed.origin + "/" ||
      (parsed.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(parsed.hostname)))
    fail("Configure o endereço público do orçamento", 503);
  const channel = req.body.channel;
  const quote = await service.detail(req.user, req.params.id);
  if (channel === "EMAIL" && (!quote.client?.email || !process.env.QUOTE_SMTP_URL || !process.env.QUOTE_EMAIL_FROM))
    fail("Confira o e-mail do cliente e a configuração SMTP", 409);
  const { token, quote: sentQuote } = await service.send(req.user, req.params.id, channel);
  const url = parsed.origin + "/proposta/" + token;
  const message = `Olá! Confira o orçamento ${quote.numberLabel} de ${quote.company?.companyName ?? "nossa assistência"} e registre sua decisão em ${url}`;
  if (channel === "EMAIL") {
    try {
      const cfg = await service.settings(req.user.tenantId);
      await documents.sendEmail({ to: quote.client.email, subject: "Orçamento " + quote.numberLabel, text: message,
        attachment: { filename: quote.numberLabel + ".pdf", content: await documents.pdf({ ...quote, ...sentQuote }, cfg.logoUrl) } });
    } catch {
      await service.event(db, quote.id, "EMAIL_FAILED", req.user, { channel });
      fail("Falha ao entregar o e-mail ao servidor SMTP", 502);
    }
    await service.event(db, quote.id, "EMAIL_SENT", req.user, { channel });
  }
  const phone = String(quote.client?.phone ?? "").replace(/\D/g, "");
  const whatsappNumber = phone.length === 10 || phone.length === 11 ? "55" + phone : phone;
  res.json({ url, message, whatsappUrl: "https://wa.me/" + whatsappNumber + "?text=" + encodeURIComponent(message) });
}));
module.exports = { router, publicRouter, expireDue: service.expireDue };
