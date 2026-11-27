const { Prisma } = require("@prisma/client");
const { createHash } = require("node:crypto");
const { prisma } = require("../../utils/prisma");
const { id } = require("../finances/domain");
const { source: lowStock } = require("../inventory/lowStock");
const { source: invoices } = require("../finances/pagedInvoices");
const { isPlatformAdmin } = require("../platformAdmin/policy");
const periods = require("../platformAdmin/accessPeriods");

const singular = (count, one, many) => count === 1 ? one : many;
const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

function createService(db = prisma) {
  async function list(user, tenant, now = new Date()) {
    const tenantId = id(user.tenantId);
    const technician = user.role === "TECHNICIAN";
    const assignedTo = technician ? id(user.id) : null;
    const admin = ["ADMIN", "TENANT_ADMIN"].includes(user.role);
    const platform = isPlatformAdmin(user);
    const notices = [];
    const add = (code, title, description, severity, revision, href, translation) =>
      notices.push({ code, title, description, severity, revision: String(revision), ...(href && { href }), ...(translation && { translation }) });

    const end = periods.billingEnd(tenant);
    if (end && end <= periods.warningLimit(now)) {
      const expired = end < now;
      const title = tenant.currentPeriodEnd ? "Assinatura da empresa" : "Período de teste da empresa";
      add("subscription", title + (expired ? " · vencimento ultrapassado" : " · vence em breve"),
        `Vencimento em ${date.format(end)}. Consulte o responsável pela assinatura.`,
        expired ? "error" : "warning", `${expired}:${end.toISOString()}`, undefined,
        { title: title + (expired ? " · vencimento ultrapassado" : " · vence em breve"),
          description: "Vencimento em {{date}}. Consulte o responsável pela assinatura.", date: end.toISOString() });
    }

    const platformScope = where => ({ ...where, id: { not: tenantId } });
    const findTenants = where => db.tenant.findMany({
      where: platformScope(where),
      select: { id: true, trialEndsAt: true, currentPeriodEnd: true },
      orderBy: { id: "asc" },
    });
    const tenantRevision = rows => createHash("sha256")
      .update(rows.map(row => `${row.id}:${periods.billingEnd(row).toISOString()}`).join(","))
      .digest("hex");
    const [orderStats, stockStats, invoiceStats, expired, expiring] = await Promise.all([
      db.$queryRaw(Prisma.sql`
        SELECT COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending,
          md5(string_agg(id::text, ',' ORDER BY id) FILTER (WHERE status = 'PENDING')) AS "pendingRevision",
          COUNT(*) FILTER (WHERE "slaDeadline" < ${now})::int AS overdue,
          md5(string_agg(id::text, ',' ORDER BY id) FILTER (WHERE "slaDeadline" < ${now})) AS "overdueRevision"
        FROM order_services
        WHERE "tenantId" = ${tenantId} AND status IN ('OPEN', 'IN_PROGRESS', 'PENDING')
          AND (${assignedTo}::int IS NULL OR "assignedTo" = ${assignedTo})
      `),
      db.$queryRaw(Prisma.sql`SELECT COUNT(*)::int AS total, md5(string_agg(i.id::text, ',' ORDER BY i.id)) AS revision ${lowStock(tenantId)}`),
      admin ? db.$queryRaw(Prisma.sql`${invoices(tenantId)}
        SELECT COUNT(*)::int AS total, md5(string_agg(id::text, ',' ORDER BY id)) AS revision FROM entries WHERE status = 'vencida'`) : null,
      platform ? findTenants(periods.billingOverdue(now)) : [],
      platform ? findTenants(periods.expiring(now)) : [],
    ]);
    const expiredCount = expired.length;
    const expiringCount = expiring.length;
    if (expiredCount) add("platform-expired", "Assinaturas vencidas",
      `${expiredCount} ${singular(expiredCount, "empresa com vencimento ultrapassado", "empresas com vencimento ultrapassado")}.`,
      "error", tenantRevision(expired), "/admin?status=subscription-overdue",
      { title: "Assinaturas vencidas", description: "{{count}} empresa(s) com vencimento ultrapassado.", count: expiredCount });
    if (expiringCount) add("platform-expiring", "Assinaturas próximas do vencimento",
      `${expiringCount} ${singular(expiringCount, "empresa vence", "empresas vencem")} nos próximos ${periods.warningDays} dias.`,
      "warning", tenantRevision(expiring), "/admin?status=expiring",
      { title: "Assinaturas próximas do vencimento", description: "{{count}} empresa(s) com vencimento nos próximos {{days}} dias.", count: expiringCount, days: periods.warningDays });
    const orders = orderStats[0];
    const assigned = assignedTo ? "&assignedTo=" + assignedTo : "";
    if (orders.overdue) add("orders-overdue", "Ordens de serviço atrasadas",
      `${orders.overdue} ${singular(orders.overdue, "ordem com prazo ultrapassado", "ordens com prazo ultrapassado")}.`,
      "error", orders.overdueRevision, "/orders?overdue=true" + assigned,
      { title: "Ordens de serviço atrasadas", description: "{{count}} ordem(ns) com prazo ultrapassado.", count: orders.overdue });
    if (orders.pending) add("orders-pending", "Ordens de serviço pendentes",
      `${orders.pending} ${singular(orders.pending, "ordem aguarda", "ordens aguardam")} resolução da pendência.`,
      "info", orders.pendingRevision, "/orders?status=PENDING" + assigned,
      { title: "Ordens de serviço pendentes", description: "{{count}} ordem(ns) aguardando resolução da pendência.", count: orders.pending });
    const stock = stockStats[0];
    if (stock.total) add("low-stock", "Estoque baixo",
      `${stock.total} ${singular(stock.total, "item atingiu", "itens atingiram")} o estoque mínimo disponível.`,
      "warning", stock.revision, "/stock/alerts",
      { title: "Estoque baixo", description: "{{count}} item(ns) atingiu(ram) o estoque mínimo disponível.", count: stock.total });
    const finance = invoiceStats?.[0];
    if (finance?.total) add("overdue-invoices", "Faturas vencidas",
      `${finance.total} ${singular(finance.total, "fatura vencida com saldo em aberto", "faturas vencidas com saldo em aberto")}.`,
      "warning", finance.revision, "/finances/faturas?status=vencida",
      { title: "Faturas vencidas", description: "{{count}} fatura(s) vencida(s) com saldo em aberto.", count: finance.total });
    return notices;
  }
  return { list };
}
module.exports = { ...createService(), createService };
