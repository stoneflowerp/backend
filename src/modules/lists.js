const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
const { handler } = require("./finances/invoiceController");
const { id, fail } = require("./finances/domain");
const { list } = require("../utils/pagination");
const specs = {
  clients: {
    model: "client",
    search: ["name", "documento", "email", "phone"],
    order: "name",
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      documento: true,
      tipoPessoa: true,
      status: true,
      createdAt: true,
    },
  },
  equipments: {
    model: "equipment",
    search: ["name", "brand", "model", "imei"],
    order: "name",
    include: { client: { select: { id: true, name: true } } },
  },
  services: {
    model: "service",
    search: ["name", "description", "category"],
    order: "name",
  },
  users: {
    model: "user",
    search: ["name", "email"],
    order: "name",
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      createdAt: true,
      commissionPercent: true,
      commissionFixed: true,
    },
  },
  technicians: {
    model: "user",
    search: ["name", "email"],
    order: "name",
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      commissionPercent: true,
      commissionFixed: true,
    },
  },
  orders: {
    model: "orderService",
    search: ["number", "physicalNumber", "description"],
    order: "createdAt",
    include: {
      client: { select: { id: true, name: true } },
      technician: { select: { id: true, name: true } },
      equipment: { select: { id: true, name: true, imei: true } },
    },
  },
  orderTypes: { model: "orderType", search: ["name"], order: "name" },
};
exports.resource = (name) =>
  handler(async (req, res) => {
    const spec = specs[name];
    const where = { tenantId: req.user.tenantId };
    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";
    if (search) {
      where.OR = spec.search.map((key) => ({
        [key]: { contains: search, mode: "insensitive" },
      }));
      if (name === "orders")
        where.OR.push({
          client: {
            tenantId: req.user.tenantId,
            name: { contains: search, mode: "insensitive" },
          },
        });
    }
    if (name === "technicians") where.role = "TECHNICIAN";
    if (req.query.clientId && ["orders", "equipments"].includes(name))
      where.clientId = id(req.query.clientId);
    if (name === "orders" && req.query.overdue === "true") {
      where.slaDeadline = { lt: new Date() };
      where.status = { in: ["OPEN", "IN_PROGRESS", "PENDING"] };
    }
    if (name === "orders" && req.query.assignedTo)
      where.assignedTo = id(req.query.assignedTo);
    if (
      req.query.status &&
      ["orders", "clients", "users", "equipments"].includes(name)
    )
      where.status = String(req.query.status);
    if (name === "users" && req.query.role) where.role = String(req.query.role);
    if (req.query.active !== undefined && name === "services")
      where.active = req.query.active === "true";
    const sort = req.query.sort || spec.order;
    if (![...spec.search, spec.order, "id"].includes(sort))
      fail("Ordenação inválida");
    const direction =
      req.query.direction || (spec.order === "createdAt" ? "desc" : "asc");
    if (!["asc", "desc"].includes(direction)) fail("Direção inválida");
    const selection =
      name === "technicians" &&
      !["ADMIN", "TENANT_ADMIN"].includes(req.user.role)
        ? { id: true, name: true, email: true, role: true, status: true }
        : spec.select;
    await list(
      db[spec.model],
      {
        where,
        ...(spec.include ? { include: spec.include } : {}),
        ...(selection ? { select: selection } : {}),
        orderBy: [{ [sort]: direction }, { id: direction }],
      },
      req,
      res,
    );
  });
