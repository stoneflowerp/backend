const { fail } = require("../modules/finances/domain");
function pagination(query = {}) {
  const integer = (value, fallback, min, max) => {
    if (value === undefined) return fallback;
    if (!/^\d+$/.test(String(value))) fail("Paginação inválida");
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < min || n > max)
      fail("Paginação inválida");
    return n;
  };
  const limit = integer(query.limit, 25, 1, 100);
  const page = integer(query.page, 1, 1, 1000000);
  const offset = integer(query.offset, (page - 1) * limit, 0, 100000000);
  return { limit, offset, page: Math.floor(offset / limit) + 1 };
}
async function list(model, args, req, res, map = (rows) => rows) {
  const p = pagination(req.query);
  const [rows, total] = await Promise.all([
    model.findMany({ ...args, skip: p.offset, take: p.limit }),
    model.count({ where: args.where }),
  ]);
  const data = await map(rows);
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
}
module.exports = { pagination, list };
