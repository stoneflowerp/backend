import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

export const getAllItems = async (req, res) => {
  const { search } = req.query;
  const where = search ? {
    OR: [
      { nome: { contains: search, mode: "insensitive" } },
      { sku: { contains: search, mode: "insensitive" } },
      { categoria: { contains: search, mode: "insensitive" } }
    ]
  } : {};

  const items = await prisma.itemEstoque.findMany({
    where,
    include: { localizacaoAtual: true }
  });
  res.json(items);
};

export const  getItemById = async (req, res) => {
  const item = await prisma.itemEstoque.findUnique({
    where: { id: Number(req.params.id) },
    include: {
      localizacaoAtual: true,
      movimentacoes: { orderBy: { dataHora: 'desc' }, take: 10 }
    }
  });
  if (!item) return res.status(404).json({ error: "Item não encontrado" });
  res.json(item);
};

export const createItem = async (req, res) => {
  try {
    const item = await prisma.itemEstoque.create({ data: req.body });
    res.status(201).json(item);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
};

export const updateItem = async (req, res) => {
  try {
    const item = await prisma.itemEstoque.update({
      where: { id: Number(req.params.id) },
      data: req.body
    });
    res.json(item);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
};

export const deleteItem = async (req, res) => {
  try {
    const item = await prisma.itemEstoque.delete({
      where: { id: Number(req.params.id) }
    });
    res.json({ deleted: true, id: item.id });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
};

export const getAllLocations = async (req, res) => {
  const locations = await prisma.localizacao.findMany({
    include: { itens: true }
  });
  res.json(locations);
};

export const getLocationById = async (req, res) => {
  const location = await prisma.localizacao.findUnique({
    where: { id: Number(req.params.id) },
    include: { itens: true }
  });
  console.log(req.params.id, 'id')
  if (!location) return res.status(404).json({ error: 'Localização não encontrada' });
  res.json(location);
};

export const createLocation = async (req, res) => {
  try {
    const location = await prisma.localizacao.create({ data: req.body });
    res.status(201).json(location);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
};

export const updateLocation = async (req, res) => {
  try {
    const location = await prisma.localizacao.update({
      where: { id: Number(req.params.id) },
      data: req.body
    });
    res.json(location);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
};

export const deleteLocation = async (req, res) => {
  try {
    const location = await prisma.localizacao.delete({
      where: { id: Number(req.params.id) }
    });
    res.json({ deleted: true, id: location.id });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
};


export const getAllMovements = async (req, res) => {
  const { itemId, osId, tipo, localId } = req.query;
  const where = {
    ...(itemId && { itemId: Number(itemId) }),
    ...(osId && { osId: Number(osId) }),
    ...(tipo && { tipo }),
    ...(localId && { OR: [{ localOrigemId: Number(localId) }, { localDestinoId: Number(localId) }] })
  };
  const movimentacoes = await prisma.movimentacaoEstoque.findMany({
    where,
    orderBy: { dataHora: 'desc' },
    include: { item: true, usuario: true, os: true }
  });
  res.json(movimentacoes);
};

export const getMovementById = async (req, res) => {
  const movimento = await prisma.movimentacaoEstoque.findUnique({
    where: { id: Number(req.params.id) },
    include: { item: true, usuario: true, os: true }
  });
  if (!movimento) return res.status(404).json({ error: 'Movimentação não encontrada' });
  res.json(movimento);
};

export const createMovement = async (req, res) => {
  try {
    const user = parseInt(req.body.usuarioId);
    const itemId = parseInt(req.body.itemId);

    const body = {
      ...req.body,
      usuarioId: user,
      itemId: itemId,
      quantidade: req.body.quantidade ? Number(req.body.quantidade) : null,
    };

    if (!body.itemId || !body.quantidade) {
      return res.status(400).json({ error: "Item e quantidade são obrigatórios" });
    }

    if (body.localOrigemId === body.localDestinoId) {
      return res.status(400).json({ error: "Destino não pode ser igual a origem." });
    }

    const { disponivel, estoqueMinimo, item } = await getAvailableStock(Number(body.itemId));
    if (!item || item.ativo === false) {
      return res.status(400).json({ error: "Item inativo ou não existe." });
    }

    if (body.quantidade > disponivel) {
      return res.status(400).json({ error: `Estoque insuficiente, disponível: ${disponivel}` });
    }

    const saldoAposMovimento = disponivel - body.quantidade;
    if (saldoAposMovimento < estoqueMinimo) {
      return res.status(400).json({
        error: `Movimentação violaria estoque mínimo. Disponível: ${disponivel}, mínimo: ${estoqueMinimo}, saldo após: ${saldoAposMovimento}`
      });
    }

    const movement = await prisma.movimentacaoEstoque.create({ data: body });
    return res.status(201).json(movement);

  } catch (e) {
    console.log(e, 'erro');
    return res.status(400).json({ error: e.message });
  }
};


export async function getAvailableStock(itemId) {
  const item = await prisma.itemEstoque.findUnique({ where: { id: itemId } });
  if (!item) return 0;

  const reservas = await prisma.reservaEstoque.findMany({
    where: {
      itemId,
      status: { in: ['PENDING', 'EFFECTIVE'] } // coloque aqui os status que devem bloquear
    }
  });

  const reservadas = reservas.reduce((s, r) => s + r.quantidade, 0);
  return item.quantidade - reservadas;
}

export const getAllReservations = async (req, res) => {
  const reservas = await prisma.reservaEstoque.findMany({
    include: { item: true, usuario: true, os: true }
  });
  res.json(reservas);
};

export const createReservation = async (req, res) => {
  try {
    const { itemId, osId, usuarioId } = req.body;
    const quantidade = Number(req.body.quantidade);

    if (!itemId || !quantidade) {
      return res.status(400).json({ error: "Item e quantidade são obrigatórios" });
    }

    const reservaExistente = await prisma.reservaEstoque.findFirst({
      where: {
        itemId: Number(itemId),
        ...(osId && { osId: Number(osId) }),
        ...(usuarioId && { usuarioId: Number(usuarioId) }),
        status: { in: ['PENDING', 'EFFECTIVE'] }
      }
    });

    if (reservaExistente) {
      return res.status(400).json({ error: "Já existe uma reserva para este item, OS e técnico." });
    }

    const disponivel = await getAvailableStock(Number(itemId));
    if (quantidade > disponivel) {
      return res.status(400).json({ error: `Estoque insuficiente, disponível: ${disponivel}` });
    }

    const itemObj = await prisma.itemEstoque.findUnique({ where: { id: Number(itemId) } });
    if (!itemObj || itemObj.ativo === false) {
      return res.status(400).json({ error: "Item inativo ou não existe." });
    }

    const reserva = await prisma.reservaEstoque.create({
      data: {
        itemId: Number(itemId),
        osId: osId ? Number(osId) : null,
        usuarioId: usuarioId ? Number(usuarioId) : null,
        quantidade,
        status: req.body.status || 'PENDING',
      }
    });

    res.status(201).json(reserva);
  } catch (e) {
    console.log(e, 'erro');
    res.status(400).json({ error: e.message });
  }
};

export const updateReservationStatus = async (req, res) => {
  try {
    const reserva = await prisma.reservaEstoque.update({
      where: { id: Number(req.params.id) },
      data: { status: req.body.status }
    });
    res.json(reserva);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
};

export const getLowStockAlerts = async (req, res) => {
  const items = await prisma.itemEstoque.findMany({
    where: { ativo: true, quantidade: { lt: prisma.itemEstoque.fields.estoqueMinimo } }
  });
  res.json(items);
};

