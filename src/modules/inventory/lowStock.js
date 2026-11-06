const lowStockSource = (
  tenantId,
  search = "",
) => Prisma.sql`FROM item_estoques i LEFT JOIN (
   SELECT r."itemId",SUM(r.quantidade) AS reserved FROM reserva_estoques r
   JOIN item_estoques scoped ON scoped.id=r."itemId"
   WHERE r.status='PENDING' AND scoped."tenantId"=${tenantId} GROUP BY r."itemId"
 ) r ON r."itemId"=i.id
 WHERE i."tenantId"=${tenantId} AND i.ativo=true
 AND i.quantidade-COALESCE(r.reserved,0)<=i."estoqueMinimo"
 AND (${search}='' OR i.nome ILIKE ${"%" + search + "%"} OR i.sku ILIKE ${"%" + search + "%"})`;
const { Prisma } = require("@prisma/client");
const { db } = require("./service");
const { handler } = require("../finances/invoiceController");
const { pagination } = require("../../utils/pagination");
module.exports = handler(async (req, res) => {
  const p = pagination(req.query),
    search = String(req.query.search || "").trim();
  const source = lowStockSource(req.user.tenantId, search);
  const [data, count] = await Promise.all([
    db.$queryRaw(
      Prisma.sql`SELECT i.*,COALESCE(r.reserved,0)::double precision AS reservado,(i.quantidade-COALESCE(r.reserved,0))::double precision AS disponivel ${source} ORDER BY disponivel,i.id OFFSET ${p.offset} LIMIT ${p.limit}`,
    ),
    db.$queryRaw(Prisma.sql`SELECT COUNT(*) AS total ${source}`),
  ]);
  const total = Number(count[0].total);
  res.json({
    data,
    pagination: {
      ...p,
      total,
      totalPages: Math.ceil(total / p.limit),
      hasNextPage: p.offset + data.length < total,
      hasPrevPage: p.offset > 0,
    },
  });
});

module.exports.source = lowStockSource;
