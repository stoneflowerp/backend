const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const stockController = require('../inventory/controller');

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
      equipmentList: { include: { equipment: true } },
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
      equipmentList: { include: { equipment: true } },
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
  if (!['ADMIN', 'SALES'].includes(req.user.role)) {
    return res.status(403).send('Acesso negado');
  }

  const {
    clientId,
    unit,
    equipmentId,
    description,
    entryCondition,
    checklist,
    assignedTo,
    contractId,
    scheduledFor,
    slaDeadline,
    billingValue,
    orderTypeId,
    physicalNumber, // vindo do front (quando digitado manualmente)
  } = req.body;

  try {
    // ==== carrega configurações de numeração física ====
    const settings = await prisma.systemSetting.findMany({
      where: { key: { in: ['OS_PHYSICAL_AUTO', 'OS_PHYSICAL_NEXT'] } },
    });
    const map = Object.fromEntries(settings.map((s) => [s.key, s.value]));
    const auto = map.OS_PHYSICAL_AUTO === 'true';
    let nextNumber = map.OS_PHYSICAL_NEXT ? Number(map.OS_PHYSICAL_NEXT) : null;

    let physicalNumberToSave = physicalNumber || null;

    if (auto) {
      if (!nextNumber) {
        return res.status(400).json({
          error:
            'Configure o próximo número físico em Configurações do Sistema.',
        });
      }

      // gera automaticamente o número físico
      physicalNumberToSave = String(nextNumber);

      // incrementa o próximo número físico
      await prisma.systemSetting.upsert({
        where: { key: 'OS_PHYSICAL_NEXT' },
        update: { value: String(nextNumber + 1) },
        create: { key: 'OS_PHYSICAL_NEXT', value: String(nextNumber + 1) },
      });
    }

    // número interno continua como antes
    const internalNumber = await gerarNumeroOS();

    const order = await prisma.orderService.create({
      data: {
        number: internalNumber,           // número interno do sistema
        physicalNumber: physicalNumberToSave, // número físico (bloco/Imetro)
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
        statusHistory: {
          create: { status: 'OPEN', changedBy: req.user.id },
        },
      },
    });

    res.status(201).json(order);
  } catch (err) {
    console.error(err);
    res
      .status(400)
      .json({ error: 'Erro ao criar OS.', detail: err?.message || err });
  }
};

// manter como está:
async function gerarNumeroOS() {
  const last = await prisma.orderService.findFirst({
    orderBy: { id: 'desc' },
  });
  return last ? `OS-${last.id + 1}` : 'OS-1';
}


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

// GET /orders/summary
exports.getOrdersSummary = async (req, res) => {
  try {
    const [total, open, inProgress, finished] = await Promise.all([
      prisma.orderService.count(),
      prisma.orderService.count({ where: { status: 'OPEN' } }),
      prisma.orderService.count({ where: { status: 'IN_PROGRESS' } }),
      prisma.orderService.count({ where: { status: 'FINISHED' } }),
    ]);

    return res.json({
      total,
      open,
      inProgress,
      finished,
    });
  } catch (err) {
    console.error(err);
    return res
      .status(400)
      .json({ error: 'Erro ao obter resumo de ordens de serviço.' });
  }
};

// POST /order-types
exports.createOrderType = async (req, res) => {
  // controle de permissão (ajuste os perfis que podem criar)
  if (!['ADMIN'].includes(req.user.role)) {
    return res.status(403).send('Acesso negado');
  }

  const {
    name,
    description,
    checklistTemplate,
  } = req.body;

  try {
    // validações básicas
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Nome do tipo de checklist é obrigatório.' });
    }

    if (!Array.isArray(checklistTemplate) || checklistTemplate.length === 0) {
      return res.status(400).json({ error: 'Checklist template é obrigatório e deve ter ao menos um campo.' });
    }

    // validação dos itens do checklist
    const invalidItem = checklistTemplate.find(
      (item) =>
        !item.id ||
        !item.tipo ||
        !item.label ||
        !['text', 'boolean', 'number', 'photo', 'signature'].includes(item.tipo)
    );

    if (invalidItem) {
      return res.status(400).json({
        error: 'Checklist possui itens inválidos. Verifique id, tipo e label de cada campo.',
      });
    }

    const orderType = await prisma.orderType.create({
      data: {
        name,
        description: description || null,
        checklistTemplate, // campo Json no Prisma
      },
    });

    return res.status(201).json(orderType);
  } catch (err) {
    console.error(err);
    return res
      .status(400)
      .json({ error: 'Erro ao criar tipo de OS.', detail: err?.message || err });
  }
};

// GET /order-types
exports.getOrderTypes = async (req, res) => {
  const orderTypes = await prisma.orderType.findMany();
  res.json(orderTypes);
};

// GET /order-types/:id
exports.getOrderTypeById = async (req, res) => {
  const id = Number(req.params.id);
  const orderType = await prisma.orderType.findUnique({ where: { id } });
  if (!orderType) return res.status(404).json({ error: 'Tipo de OS não encontrado.' });
  res.json(orderType);
};

// PUT /order-types/:id
exports.updateOrderType = async (req, res) => {
  const id = Number(req.params.id);
  const { name, description, code, checklistTemplate } = req.body;

  try {
    const updated = await prisma.orderType.update({
      where: { id },
      data: {
        ...(name && { name }),
        ...(description !== undefined && { description }),
        ...(code !== undefined && { code }),
        ...(checklistTemplate !== undefined && { checklistTemplate }),
      },
    });
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: 'Erro ao atualizar tipo de OS.', detail: err?.message || err });
  }
};

// DELETE /order-types/:id
exports.deleteOrderType = async (req, res) => {
  if (req.user.role !== 'ADMIN') return res.status(403).send('Acesso negado');
  await prisma.orderType.delete({ where: { id: Number(req.params.id) } });
  res.json({ success: true });
};

// POST /orders/finishOrder/:id
exports.finishOrder = async (req, res) => {
  const id = Number(req.params.id);
  const { description, checklistResponses, partsUsed } = req.body;

  try {
    // valida e aplica regras de estoque para cada peça
    if (Array.isArray(partsUsed) && partsUsed.length > 0) {
      for (const part of partsUsed) {
        const itemId = Number(part.itemId);
        const quantidade = Number(part.quantidade || 0);

        if (!itemId || !quantidade) {
          return res.status(400).json({ error: 'Item e quantidade são obrigatórios em partsUsed.' });
        }

        const disponivel = await stockController.getAvailableStock(itemId);
        if (quantidade > disponivel) {
          return res.status(400).json({
            error: `Estoque insuficiente para o item ${itemId}. Disponível: ${disponivel}`,
          });
        }

        // aqui você pode usar aquela lógica de mínimo também, se quiser
      }
    }

    // atualiza OS (status + descrição + checklist)
    const updatedOrder = await prisma.orderService.update({
      where: { id },
      data: {
        status: 'FINISHED',
        description,
        checklistResponses,
        statusHistory: {
          create: {
            status: 'FINISHED',
            changedBy: req.user.id,
          },
        },
      },
      include: {
        client: true,
        technician: true,
      },
    });

    // cria registros de OrderPart e movimentações de estoque
    if (Array.isArray(partsUsed) && partsUsed.length > 0) {
      for (const part of partsUsed) {
        const itemId = Number(part.itemId);
        const quantidade = Number(part.quantidade || 0);

        await prisma.orderPart.create({
          data: {
            orderId: id,
            itemId,
            quantidade,
          },
        });

        // opcional: registrar movimentação de saída vinculada à OS
        await prisma.movimentacaoEstoque.create({
          data: {
            tipo: 'SAIDA',
            itemId,
            quantidade,
            osId: id,
            usuarioId: req.user.id,
            observacao: 'Consumo em OS',
          },
        });
      }
    }

    return res.json(updatedOrder);
  } catch (err) {
    console.error(err);
    return res.status(400).json({
      error: 'Erro ao finalizar OS.',
      detail: err?.message || err,
    });
  }
};

// POST /orders/:id/checkin
exports.checkInOrder = async (req, res) => {
  const id = Number(req.params.id);
  const { location } = req.body; // { latitude, longitude, accuracy }

  if (!location) {
    return res.status(400).json({ error: 'Localização é obrigatória no check-in.' });
  }

  try {
    const updated = await prisma.orderService.update({
      where: { id },
      data: {
        startedAt: new Date(),
        startLocation: location,
        status: 'IN_PROGRESS',
        statusHistory: {
          create: { status: 'IN_PROGRESS', changedBy: req.user.id },
        },
      },
    });
    res.json(updated);
  } catch (e) {
    res.status(400).json({ error: 'Erro ao fazer check-in.', detail: e.message });
  }
};

