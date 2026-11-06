const { PrismaClient, Prisma } = require("@prisma/client");
const { id } = require("../finances/domain");
const db = new PrismaClient();
function createDashboardService(prisma = db) {
  async function get(user, now = new Date()) {
    const where = {
      tenantId: id(user.tenantId),
      ...(user.role === "TECHNICIAN" ? { assignedTo: id(user.id) } : {}),
    };
    const active = {
      ...where,
      status: { in: ["OPEN", "IN_PROGRESS", "PENDING"] },
    };
    const admin = ["ADMIN", "TENANT_ADMIN"].includes(user.role);
    const stockSource = require("../inventory/lowStock").source;
    const invoiceSource = admin
      ? require("../finances/pagedInvoices").source
      : null;
    const [counts, overdue, attention, stock, finance] = await Promise.all([
      prisma.orderService.groupBy({
        by: ["status"],
        where: active,
        _count: { id: true },
      }),
      prisma.orderService.count({
        where: { ...active, slaDeadline: { lt: now } },
      }),
      prisma.orderService.findMany({
        where: active,
        select: {
          id: true,
          number: true,
          status: true,
          pendingReason: true,
          slaDeadline: true,
          scheduledFor: true,
          createdAt: true,
          client: { select: { name: true } },
        },
        orderBy: [
          { slaDeadline: { sort: "asc", nulls: "last" } },
          { createdAt: "asc" },
          { id: "asc" },
        ],
        take: 8,
      }),
      prisma.$queryRaw(
        Prisma.sql`SELECT COUNT(*) AS total ${stockSource(user.tenantId)}`,
      ),
      admin
        ? prisma.$queryRaw(
            Prisma.sql`${invoiceSource(user.tenantId)} SELECT COALESCE(SUM(remaining) FILTER(WHERE status NOT IN('rascunho','cancelada')),0)::double precision AS outstanding,COALESCE(SUM(remaining) FILTER(WHERE status='vencida'),0)::double precision AS overdue FROM entries`,
          )
        : Promise.resolve(null),
    ]);
    const count = (status) =>
      counts.find((row) => row.status === status)?._count.id || 0;
    return {
      canCreateOrder: ["ADMIN", "TENANT_ADMIN", "SALES"].includes(user.role),
      assignedTo: user.role === "TECHNICIAN" ? user.id : null,
      scope: user.role === "TECHNICIAN" ? "assigned" : "company",
      orders: {
        open: count("OPEN"),
        inProgress: count("IN_PROGRESS"),
        pending: count("PENDING"),
        overdue,
      },
      attention,
      lowStock: Number(stock[0].total),
      finance: finance ? finance[0] : null,
      updatedAt: now.toISOString(),
    };
  }
  return { get };
}
module.exports = { ...createDashboardService(), createDashboardService };
