const { Prisma } = require("@prisma/client");
const { db } = require("./service");
const { handler } = require("./invoiceController");
const { pagination } = require("../../utils/pagination");
const { fail, id } = require("./domain");
const base = (tenantId) => Prisma.sql`
 WITH paid AS (
 SELECT p."invoiceId", SUM(ROUND(p.amount::numeric*100))/100 AS amount
 FROM payments p JOIN invoices i ON i.id=p."invoiceId" WHERE i."tenantId"=${tenantId} GROUP BY p."invoiceId"
 ), legacy_paid AS (
 SELECT p."orderId",SUM(ROUND(p.amount::numeric*100))/100 AS amount FROM order_payments p
 JOIN order_services o ON o.id=p."orderId" WHERE o."tenantId"=${tenantId} GROUP BY p."orderId"
 ), legacy AS (
 SELECT li.*,LEAST(li.amount::numeric,GREATEST(0,COALESCE(lp.amount,0)-COALESCE(SUM(li.amount::numeric) OVER(PARTITION BY li."orderId" ORDER BY li."issueDate",li.id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0))) AS allocated
 FROM order_invoices li JOIN order_services o ON o.id=li."orderId" LEFT JOIN legacy_paid lp ON lp."orderId"=li."orderId" WHERE o."tenantId"=${tenantId}
 ), entries AS (
 SELECT i.id,i."invoiceNumber",i."orderServiceId",o."clientId",c.name AS client,i."createdAt",i."dueDate",i.total::double precision AS total,i.total::double precision AS amount,COALESCE(p.amount,0)::double precision AS "amountPaid",GREATEST(0,i.total-COALESCE(p.amount,0))::double precision AS remaining,false AS legacy,i."nfeStatus",
 CASE WHEN i.status::text IN('rascunho','cancelada') THEN i.status::text WHEN COALESCE(p.amount,0)>=i.total THEN 'paga' WHEN i."dueDate"::date<(now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 'vencida' WHEN COALESCE(p.amount,0)>0 THEN 'pago_parcial' ELSE 'emitida' END AS status
 FROM invoices i JOIN order_services o ON o.id=i."orderServiceId" JOIN clients c ON c.id=o."clientId" LEFT JOIN paid p ON p."invoiceId"=i.id WHERE i."tenantId"=${tenantId} AND o."tenantId"=${tenantId}
 UNION ALL
 SELECT -li.id,CONCAT('LEG-',li.id),li."orderId",o."clientId",c.name,li."createdAt",NULL::timestamp,li.amount::double precision,li.amount::double precision,li.allocated::double precision,GREATEST(0,li.amount-li.allocated)::double precision,true,NULL::text,
 CASE WHEN li.allocated>=li.amount THEN 'paga' WHEN li.allocated>0 THEN 'pago_parcial' ELSE 'emitida' END
 FROM legacy li JOIN order_services o ON o.id=li."orderId" JOIN clients c ON c.id=o."clientId"
 )`;
module.exports = handler(async (req, res) => {
  const p = pagination(req.query),
    search = String(req.query.search || "").trim(),
    status = String(req.query.status || "");
  if (
    status &&
    ![
      "rascunho",
      "cancelada",
      "emitida",
      "paga",
      "pago_parcial",
      "vencida",
    ].includes(status)
  )
    fail("Status inválido");
  const clientId = req.query.clientId ? id(req.query.clientId) : null;
  const filters = Prisma.sql` WHERE (${search}='' OR "invoiceNumber" ILIKE ${"%" + search + "%"} OR client ILIKE ${"%" + search + "%"}) AND (${status}='' OR status=${status}) AND (${clientId}::int IS NULL OR "clientId"=${clientId}::int)`;
  const [data, count] = await Promise.all([
    db.$queryRaw(
      Prisma.sql`${base(req.user.tenantId)} SELECT * FROM entries ${filters} ORDER BY "createdAt" DESC,id DESC OFFSET ${p.offset} LIMIT ${p.limit}`,
    ),
    db.$queryRaw(
      Prisma.sql`${base(req.user.tenantId)} SELECT COUNT(*) AS total FROM entries ${filters}`,
    ),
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

module.exports.source = base;
