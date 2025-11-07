const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// Lista/filtro com campos detalhados da OS
exports.getAllOrders = async (req, res) => {
  const { clientId, status, assignedTo } = req.query;
  const where = {};
  if (clientId) where.clientId = Number(clientId);
  if (status) where.status = status;
  if (assignedTo) where.assignedTo = Number(assignedTo);

  const orders = await prisma.orderService.findMany({
    where,
    include: {
      client: true,
      equipmentList: { include: { equipment: true }},
      technician: true,
      evidences: true,
      notes: true,
      statusHistory: true
    }
  });
  res.json(orders);
};

// Detalhe completo da OS
exports.getOrderById = async (req, res) => {
  const id = Number(req.params.id);
  const order = await prisma.orderService.findUnique({
    where: { id },
    include: {
      client: true,
      equipmentList: { include: { equipment: true }},
      technician: true,
      evidences: true,
      notes: true,
      statusHistory: true
    }
  });
  if (!order) return res.status(404).json({ error: 'Ordem não encontrada.' });
  res.json(order);
};

// Criação de OS detalhada
exports.createOrder = async (req, res) => {
  if (!['ADMIN', 'SALES'].includes(req.user.role)) return res.status(403).send('Acesso negado');
  const {
    clientId, unit, equipmentIds, description, entryCondition,
    checklist, assignedTo, contractId, scheduledFor, slaDeadline, billingValue
  } = req.body;

  try {
    const order = await prisma.orderService.create({
      data: {
        number: await gerarNumeroOS(),
        clientId,
        unit,
        description,
        entryCondition,
        checklist,
        assignedTo,
        contractId,
        scheduledFor,
        slaDeadline,
        billingValue,
        equipmentList: equipmentIds
          ? { create: equipmentIds.map(equipmentId => ({ equipmentId })) }
          : undefined,
        statusHistory: { create: { status: 'OPEN', changedBy: req.user.id } }
      }
    });
    res.status(201).json(order);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: 'Erro ao criar OS.', detail: err });
  }
};

// Atualização parcial de OS (inclui histórico de status)
exports.updateOrder = async (req, res) => {
  const id = Number(req.params.id);
  let data = { ...req.body };

  // Se alterar status, grava histórico
  if (data.status) {
    data.statusHistory = {
      create: {
        status: data.status,
        changedBy: req.user.id
      }
    };
  }

  // Atualiza aninhado: equipamentos, checklist, pendência, valores, etc
  try {
    const updated = await prisma.orderService.update({
      where: { id },
      data,
      include: {
        statusHistory: true
      }
    });
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: 'Erro ao atualizar OS.', detail: err });
  }
};

// Deleção protegida
exports.deleteOrder = async (req, res) => {
  if (req.user.role !== 'ADMIN') return res.status(403).send('Acesso negado');
  await prisma.orderService.delete({ where: { id: Number(req.params.id) } });
  res.json({ success: true });
};

// Exemplo: função utilitária para gerar número sequencial da OS
async function gerarNumeroOS() {
  // Pode ser incrementado com ano, código da empresa, etc.
  const last = await prisma.orderService.findFirst({
    orderBy: { id: 'desc' }
  });
  return last ? `OS-${last.id + 1}` : 'OS-1';
}
