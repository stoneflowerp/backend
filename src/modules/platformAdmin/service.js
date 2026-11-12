const bcrypt = require("bcrypt");
const { prisma } = require("../../utils/prisma");
const { cents, fail, id } = require("../finances/domain");
const { pagination } = require("../../utils/pagination");
const { PRINCIPAL_TENANT_ID } = require("./policy");
const periods = require("./accessPeriods");
const { ensureAvailable, provisionTenant } = require("../auth/provisionTenant");

const fields = {
  id: true, name: true, companyName: true, companyDocument: true,
  companyEmail: true, isActive: true, status: true, trialEndsAt: true,
  currentPeriodEnd: true, plan: true, monthlyPrice: true, updatedAt: true,
};
const editable = ["isActive", "trialEndsAt", "currentPeriodEnd", "plan", "monthlyPrice"];

function text(value, label, max, min = 1) {
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max)
    fail(label + " inválido.");
  return value.trim();
}

function endOfDay(value) {
  if (value === null) return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    fail("Informe uma data no formato AAAA-MM-DD ou deixe em branco.");
  const day = new Date(value + "T00:00:00Z");
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== value)
    fail("Data de vencimento inválida.");
  return new Date(value + "T23:59:59.999-03:00");
}

function accessState(row, now) {
  if (!row.isActive) return "BLOCKED";
  if (row.currentPeriodEnd && row.currentPeriodEnd >= now) return "ACTIVE";
  if (row.trialEndsAt && row.trialEndsAt >= now) return "TRIAL";
  return "OVERDUE";
}

function email(value) {
  const normalized = text(value, "E-mail", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) fail("E-mail inválido.");
  return normalized;
}

const snapshot = row => ({
  isActive: row.isActive, status: row.status,
  trialEndsAt: row.trialEndsAt?.toISOString() ?? null,
  currentPeriodEnd: row.currentPeriodEnd?.toISOString() ?? null,
  plan: row.plan, monthlyPrice: row.monthlyPrice,
});

async function provisionRestricted(tx, input, select) {
  const [created] = await tx.$queryRaw`
    SELECT public.stoneflow_provision_trial(
      ${input.name}, ${input.companyName}, ${input.companyDocument}, ${input.adminName},
      ${input.adminEmail}, ${input.passwordHash}, ${input.trialEndsAt}::timestamp
    ) AS id
  `;
  return tx.tenant.findUniqueOrThrow({ where: { id: created.id }, select });
}

function createService(db = prisma, provision = provisionTenant) {
  async function tenants(query) {
    const { offset, limit, page } = pagination(query);
    const now = new Date();
    const accessible = { isActive: true, ...periods.validPeriod(now) };
    const blocked = { isActive: false };
    const overdue = periods.overdue(now);
    const status = query.status;
    if (status && !["accessible", "blocked", "overdue", "expiring", "subscription-overdue"].includes(status))
      fail("Filtro de acesso inválido.");
    const search = query.search === undefined ? "" : text(query.search, "Busca", 100, 0);
    const digits = search.replace(/[.\/-]/g, "");
    const formattedCnpj = digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
    const filters = {
      accessible, blocked, overdue, expiring: periods.expiring(now),
      "subscription-overdue": periods.billingOverdue(now),
    };
    const where = { AND: [
      status ? filters[status] : {},
      ...(search ? [{ OR: [
        ...["companyName", "companyDocument", "name", "companyEmail"]
          .map(field => ({ [field]: { contains: search, mode: "insensitive" } })),
        ...(/^\d{14}$/.test(digits) ? [{ companyDocument: { in: [digits, formattedCnpj] } }] : []),
      ] }] : []),
    ] };
    const [rows, total, openCount, blockedCount, overdueCount] = await Promise.all([
      db.tenant.findMany({ where, select: { ...fields, _count: { select: { users: true } } }, orderBy: { id: "desc" }, skip: offset, take: limit }),
      db.tenant.count({ where }),
      db.tenant.count({ where: accessible }),
      db.tenant.count({ where: blocked }),
      db.tenant.count({ where: overdue }),
    ]);
    return {
      data: rows.map(row => ({ ...row, access: accessState(row, now) })),
      summary: { accessible: openCount, blocked: blockedCount, overdue: overdueCount },
      pagination: { offset, limit, page, total },
    };
  }

  async function updateTenant(tenantId, input, actor) {
    if (!input || typeof input !== "object" || Array.isArray(input)) fail("Dados inválidos.");
    const reason = text(input.reason, "Motivo", 250, 3);
    if (Object.keys(input).some(key => ![...editable, "reason", "updatedAt"].includes(key)))
      fail("O pedido contém campos que não podem ser alterados.");
    const changes = {};
    if ("isActive" in input) {
      if (typeof input.isActive !== "boolean") fail("Situação inválida.");
      changes.isActive = input.isActive;
    }
    for (const key of ["trialEndsAt", "currentPeriodEnd"])
      if (key in input) changes[key] = endOfDay(input[key]);
    if ("plan" in input) changes.plan = input.plan === null ? null : text(input.plan, "Plano", 60);
    if ("monthlyPrice" in input)
      changes.monthlyPrice = input.monthlyPrice === null ? null : cents(input.monthlyPrice, "Mensalidade") / 100;
    if (!Object.keys(changes).length) fail("Informe pelo menos uma alteração.");
    const target = id(tenantId);
    return db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${target} FOR UPDATE`;
      const before = await tx.tenant.findUnique({ where: { id: target }, select: fields });
      if (!before) fail("Empresa não encontrada.", 404);
      if (input.updatedAt !== before.updatedAt.toISOString())
        fail("A empresa foi alterada. Atualize a lista e tente novamente.", 409);
      const now = new Date();
      const nextState = accessState({ ...before, ...changes }, now);
      if (target === PRINCIPAL_TENANT_ID && ["BLOCKED", "OVERDUE"].includes(nextState))
        fail("A empresa principal precisa manter acesso para administrar a plataforma.", 409);
      const after = await tx.tenant.update({
        where: { id: target },
        data: { ...changes, status: nextState, updatedAt: new Date(Math.max(now.getTime(), before.updatedAt.getTime() + 1)) },
        select: fields,
      });
      await tx.platformTenantAudit.create({
        data: { tenantId: target, actor, reason,
          action: before.isActive === after.isActive ? "UPDATE" : after.isActive ? "UNBLOCK" : "BLOCK",
          previous: snapshot(before), next: snapshot(after),
        },
      });
      return { ...after, access: nextState };
    });
  }

  async function createTenant(input, actor) {
    const name = text(input?.name, "Identificador", 40).toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) fail("Use apenas letras, números e hífen no identificador.");
    const companyName = text(input.companyName, "Nome da empresa", 150);
    const companyDocument = text(input.companyDocument, "CNPJ", 100)
      .normalize("NFKC")
      .replace(/[\s./\p{Cf}\p{Pd}]/gu, "");
    if (!/^\d+$/.test(companyDocument)) fail("O CNPJ contém caracteres inválidos. Use os números com ou sem máscara.");
    if (companyDocument.length !== 14) fail(`Informe o CNPJ com 14 dígitos. Foram recebidos ${companyDocument.length}.`);
    const adminName = text(input.adminName, "Nome do administrador", 150);
    const adminEmail = email(input.adminEmail);
    const password = input.adminPassword;
    if (typeof password !== "string" || password.trim().length < 12 || Buffer.byteLength(password) > 72)
      fail("Use uma senha inicial com 12 caracteres ou mais e até 72 bytes.");
    const trialEndsAt = endOfDay(input.trialEndsAt);
    if (!trialEndsAt || trialEndsAt < new Date()) fail("Escolha um vencimento de teste hoje ou no futuro.");
    const hash = await bcrypt.hash(password, 12);
    return db.$transaction(async tx => {
      await ensureAvailable(tx, companyDocument, name);
      const row = await provision(tx, {
        name, companyName, companyDocument, adminName, adminEmail, passwordHash: hash,
        status: "TRIAL", trialEndsAt,
      }, fields);
      await tx.platformTenantAudit.create({
        data: { tenantId: row.id, actor, action: "CREATE", reason: "Cadastro de empresa pela plataforma", next: snapshot(row) },
      });
      return { ...row, access: "TRIAL" };
    });
  }

  async function history(tenantId, query) {
    const target = id(tenantId);
    const { limit, offset, page } = pagination(query);
    const where = { tenantId: target };
    const [data, total] = await Promise.all([
      db.platformTenantAudit.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: offset, take: limit }),
      db.platformTenantAudit.count({ where }),
    ]);
    return { data, pagination: { limit, offset, page, total } };
  }

  return { tenants, updateTenant, createTenant, history };
}

module.exports = { ...createService(), createService, accessState, provisionRestricted };
