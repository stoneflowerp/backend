const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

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

exports.getOrdersTypes = async (req, res) => {
  const orderTypes = await prisma.orderType.findMany();
  res.json(orderTypes);
}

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

exports.createOrder = async (req, res) => {
  if (!['ADMIN', 'SALES'].includes(req.user.role)) return res.status(403).send('Acesso negado');

  const {
    clientId,
    unit,
    equipmentId,        // vem do front
    description,
    entryCondition,
    checklist,
    assignedTo,
    contractId,
    scheduledFor,
    slaDeadline,
    billingValue,
    orderTypeId,        // tipo da OS
    physicalNumber      // NOVO: número físico da OS (papel/sistema antigo)
  } = req.body;

  try {
    const order = await prisma.orderService.create({
      data: {
        number: physicalNumber || await gerarNumeroOS(), // se vier físico usa ele, senão gera
        clientId,
        unit,
        description,
        entryCondition,
        checklistResponses: checklist,
        assignedTo,
        contractId,
        scheduledFor,
        slaDeadline,
        billingValue,
        typeId: orderTypeId || null,
        equipmentId: equipmentId || null,
        statusHistory: { create: { status: 'OPEN', changedBy: req.user.id } }
      }
    });

    res.status(201).json(order);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: 'Erro ao criar OS.', detail: err });
  }
};


exports.updateOrder = async (req, res) => {
  const id = Number(req.params.id);
  let data = { ...req.body };

  if (data.status) {
    data.statusHistory = {
      create: {
        status: data.status,
        changedBy: req.user.id
      }
    };
  }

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

exports.deleteOrder = async (req, res) => {
  if (req.user.role !== 'ADMIN') return res.status(403).send('Acesso negado');
  await prisma.orderService.delete({ where: { id: Number(req.params.id) } });
  res.json({ success: true });
};

async function gerarNumeroOS() {
  const last = await prisma.orderService.findFirst({
    orderBy: { id: 'desc' }
  });
  return last ? `OS-${last.id + 1}` : 'OS-1';
}
