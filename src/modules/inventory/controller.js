const stock = require("./service");
const db = stock.db;
const { handler } = require("../finances/invoiceController");
const { cents, fail, id } = require("../finances/domain");
const { list } = require("../../utils/pagination");
const userSelect = { id: true, name: true, role: true };
const details = {
  item: true,
  usuario: { select: userSelect },
  os: { select: { id: true, number: true, status: true } },
};
const text = (v, label, required = false) => {
  if (v === undefined || v === null || v === "") {
    if (required) fail(label + " obrigatório");
    return null;
  }
  if (typeof v !== "string") fail(label + " inválido");
  return v.trim() || null;
};
async function balances(rows) {
  if (!rows.length) return rows;
  const sums = await db.reservaEstoque.groupBy({
    by: ["itemId"],
    where: { itemId: { in: rows.map((i) => i.id) }, status: "PENDING" },
    _sum: { quantidade: true },
  });
  return rows.map((i) => {
    const reserved = sums.find((s) => s.itemId === i.id)?._sum.quantidade || 0;
    return { ...i, reservado: reserved, disponivel: i.quantidade - reserved };
  });
}
exports.getAllItems = handler(async (req, res) => {
  const where = { tenantId: req.user.tenantId };
  if (req.query.search)
    where.OR = ["nome", "sku", "categoria"].map((key) => ({
      [key]: { contains: String(req.query.search), mode: "insensitive" },
    }));
  if (req.query.active !== undefined) where.ativo = req.query.active === "true";
  await list(
    db.itemEstoque,
    {
      where,
      include: { localizacaoAtual: true },
      orderBy: [{ nome: "asc" }, { id: "asc" }],
    },
    req,
    res,
    balances,
  );
});
exports.getItemById = handler(async (req, res) => {
  const item = await db.itemEstoque.findFirst({
    where: { id: id(req.params.id), tenantId: req.user.tenantId },
    include: {
      localizacaoAtual: true,
      movimentacoes: {
        orderBy: [{ dataHora: "desc" }, { id: "desc" }],
        take: 10,
      },
    },
  });
  if (!item) fail("Item não encontrado", 404);
  res.json((await balances([item]))[0]);
});
function itemInput(body) {
  const out = {};
  for (const [target, alias] of Object.entries({
    nome: "name",
    descricao: "description",
    sku: "sku",
    categoria: "category",
    unidade: "unit",
  })) {
    if (body[target] !== undefined || body[alias] !== undefined)
      out[target] = text(
        body[target] ?? body[alias],
        target,
        target === "nome",
      );
  }
  if (body.estoqueMinimo !== undefined || body.minStock !== undefined)
    out.estoqueMinimo = stock.quantity(
      body.estoqueMinimo ?? body.minStock,
      true,
    );
  if (body.precoVenda !== undefined)
    out.precoVenda =
      body.precoVenda === null ? null : cents(body.precoVenda, "Preço de venda") / 100;
  if (body.ativo !== undefined) {
    if (typeof body.ativo !== "boolean") fail("Ativo inválido");
    out.ativo = body.ativo;
  }
  return out;
}
exports.createItem = handler(async (req, res) => {
  const data = itemInput(req.body);
  if (!data.nome) fail("Nome obrigatório");
  const amount = stock.quantity(
    req.body.quantidade ?? req.body.quantity ?? 0,
    true,
  );
  const item = await db.$transaction(async (tx) => {
    const localizacaoId = await stock.location(
      tx,
      req.user.tenantId,
      req.body.localizacaoId ?? req.body.locationId,
    );
    if (data.ativo === false && amount > 0)
      fail("Saldo inicial exige item ativo");
    const created = await tx.itemEstoque.create({
      data: {
        ...data,
        tenantId: req.user.tenantId,
        quantidade: amount,
        localizacaoId,
      },
      include: { localizacaoAtual: true },
    });
    if (amount)
      await stock.ledger(
        tx,
        req.user,
        created,
        "ENTRADA",
        amount,
        null,
        "Saldo inicial",
      );
    return created;
  });
  res.status(201).json(item);
});
exports.updateItem = handler(async (req, res) => {
  const item = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM item_estoques WHERE id=${id(req.params.id)} AND "tenantId"=${id(req.user.tenantId)} FOR UPDATE`;
    const current = await tx.itemEstoque.findFirst({
      where: { id: id(req.params.id), tenantId: req.user.tenantId },
    });
    if (!current) fail("Item não encontrado", 404);
    const amount = req.body.quantidade ?? req.body.quantity;
    if (
      amount !== undefined &&
      stock.quantity(amount, true) !== current.quantidade
    )
      fail(
        "Altere o saldo por uma movimentação de entrada ou saída, não pelo cadastro",
      );
    const data = itemInput(req.body);
    if (
      req.body.localizacaoId !== undefined ||
      req.body.locationId !== undefined
    ) {
      const loc = await stock.location(
        tx,
        req.user.tenantId,
        req.body.localizacaoId ?? req.body.locationId,
      );
      if (loc !== current.localizacaoId && current.quantidade > 0)
        fail("Use transferência para alterar o local de um item com saldo");
      data.localizacaoId = loc;
    }
    if (
      data.ativo === false &&
      (current.quantidade > 0 ||
        (await stock.available(tx, current)) !== current.quantidade)
    )
      fail("Zere o saldo e encerre as reservas antes de inativar");
    if (
      data.ativo === false &&
      ((await tx.orderPart.count({
        where: {
          itemId: current.id,
          order: { status: { notIn: ["FINISHED", "CANCELED"] } },
        },
      })) ||
        (await tx.reservaEstoque.count({
          where: {
            itemId: current.id,
            status: "EFFECTIVE",
            OR: [
              { osId: null },
              { os: { status: { notIn: ["FINISHED", "CANCELED"] } } },
            ],
          },
        })))
    )
      fail(
        "Item possui consumo em operação aberta; encerre ou devolva antes de inativar",
        409,
      );
    return tx.itemEstoque.update({
      where: { id: current.id },
      data,
      include: { localizacaoAtual: true },
    });
  });
  res.json(item);
});
exports.deleteItem = handler(async (req, res) => {
  req.body = { ativo: false };
  await exports.updateItem(req, res);
});
exports.getAllLocations = handler(async (req, res) => {
  const where = { tenantId: req.user.tenantId };
  if (req.query.search)
    where.nome = { contains: String(req.query.search), mode: "insensitive" };
  await list(
    db.localizacao,
    {
      where,
      include: { _count: { select: { itens: true } } },
      orderBy: [{ nome: "asc" }, { id: "asc" }],
    },
    req,
    res,
    (rows) => rows.map((r) => ({ ...r, itemCount: r._count.itens })),
  );
});
exports.getLocationById = handler(async (req, res) => {
  const location = await db.localizacao.findFirst({
    where: { id: id(req.params.id), tenantId: req.user.tenantId },
  });
  if (!location) fail("Local não encontrado", 404);
  res.json(location);
});
exports.createLocation = handler(async (req, res) =>
  res.status(201).json(
    await db.localizacao.create({
      data: {
        tenantId: req.user.tenantId,
        nome: text(req.body.nome ?? req.body.name, "Nome", true),
        tipo: text(req.body.tipo ?? req.body.type, "Tipo"),
      },
    }),
  ),
);
exports.updateLocation = handler(async (req, res) => {
  const result = await db.localizacao.updateMany({
    where: { id: id(req.params.id), tenantId: req.user.tenantId },
    data: {
      nome: text(req.body.nome ?? req.body.name, "Nome", true),
      tipo: text(req.body.tipo ?? req.body.type, "Tipo"),
    },
  });
  if (!result.count) fail("Local não encontrado", 404);
  res.json({ updated: true });
});
exports.deleteLocation = handler(async (req, res) => {
  await db.$transaction(async (tx) => {
    const key = id(req.params.id);
    await tx.$queryRaw`SELECT id FROM localizacoes WHERE id=${key} AND "tenantId"=${id(req.user.tenantId)} FOR UPDATE`;
    const loc = await tx.localizacao.findFirst({
      where: { id: key, tenantId: req.user.tenantId },
    });
    if (!loc) fail("Local não encontrado", 404);
    if (await tx.itemEstoque.count({ where: { localizacaoId: key } }))
      fail("Local possui itens vinculados", 409);
    await tx.localizacao.delete({ where: { id: key } });
  });
  res.json({ deleted: true });
});
exports.getAllMovements = handler(async (req, res) => {
  const where = { item: { tenantId: req.user.tenantId } };
  if (req.query.itemId) where.itemId = id(req.query.itemId);
  if (req.query.osId) where.osId = id(req.query.osId);
  if (req.query.tipo) where.tipo = stock.movementType(req.query.tipo);
  if (req.query.search)
    where.OR = [
      {
        item: {
          tenantId: req.user.tenantId,
          nome: { contains: String(req.query.search), mode: "insensitive" },
        },
      },
      {
        observacao: { contains: String(req.query.search), mode: "insensitive" },
      },
    ];
  await list(
    db.movimentacaoEstoque,
    {
      where,
      include: details,
      orderBy: [{ dataHora: "desc" }, { id: "desc" }],
    },
    req,
    res,
  );
});
exports.getMovementById = handler(async (req, res) => {
  const movement = await db.movimentacaoEstoque.findFirst({
    where: { id: id(req.params.id), item: { tenantId: req.user.tenantId } },
    include: details,
  });
  if (!movement) fail("Movimentação não encontrada", 404);
  res.json(movement);
});
exports.createMovement = handler(async (req, res) =>
  res.status(201).json(await stock.createMovement(req.user, req.body)),
);
exports.getAllReservations = handler(async (req, res) => {
  const where = { item: { tenantId: req.user.tenantId } };
  if (req.query.status) where.status = String(req.query.status);
  if (req.query.osId) where.osId = id(req.query.osId);
  if (req.query.search)
    where.item.nome = {
      contains: String(req.query.search),
      mode: "insensitive",
    };
  await list(
    db.reservaEstoque,
    {
      where,
      include: details,
      orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
    },
    req,
    res,
  );
});
exports.createReservation = handler(async (req, res) =>
  res.status(201).json(await stock.createReservation(req.user, req.body)),
);
exports.updateReservationStatus = handler(async (req, res) =>
  res.json(
    await stock.changeReservation(req.user, req.params.id, req.body.status),
  ),
);
exports.getAvailableStock = async (itemId, tenantId) => {
  const item = await db.itemEstoque.findFirst({
    where: { id: id(itemId), tenantId: id(tenantId) },
  });
  if (!item) fail("Item não encontrado", 404);
  return stock.available(db, item);
};
exports.getLowStockAlerts = (req, res) => require("./lowStock")(req, res);
