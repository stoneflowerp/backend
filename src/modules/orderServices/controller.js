const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const stockController = require('../inventory/controller');
const puppeteer = require("puppeteer");

exports.emitirOS = async (req, res) => {
  const id = Number(req.params.id);

  try {
    const order = await prisma.orderService.findUnique({
      where: { id },
      include: {
        client: true,
        technician: true,
        serviceItems: { include: { service: true } },
        expenses: true,
        equipmentList: { include: { equipment: true } },
      },
    });

    if (!order) {
      return res.status(404).json({ error: "Ordem não encontrada" });
    }

    const html = `
      <html>
      <head>
        <style>
          body { font-family: Arial; padding: 30px; }
          h1 { text-align: center; }
          .section { margin-top: 20px; }
          table { width: 100%; border-collapse: collapse; margin-top: 10px; }
          th, td { border: 1px solid #ddd; padding: 8px; }
          th { background: #f5f5f5; }
        </style>
      </head>
      <body>

        <h1>ORDEM DE SERVIÇO</h1>

        <div class="section">
          <strong>Número:</strong> ${order.number} <br/>
          <strong>Cliente:</strong> ${order.client?.name || "-"} <br/>
          <strong>Status:</strong> ${order.status} <br/>
          <strong>Data:</strong> ${new Date(order.createdAt).toLocaleDateString()}
        </div>

        <div class="section">
          <strong>Descrição:</strong>
          <p>${order.description || "-"}</p>
        </div>

        <div class="section">
          <strong>Serviços</strong>
          <table>
            <tr>
              <th>Serviço</th>
              <th>Qtd</th>
              <th>Valor</th>
              <th>Total</th>
            </tr>
            ${order.serviceItems.map(item => `
              <tr>
                <td>${item.service?.name}</td>
                <td>${item.quantity}</td>
                <td>R$ ${item.unitPrice}</td>
                <td>R$ ${item.totalPrice}</td>
              </tr>
            `).join("")}
          </table>
        </div>

        <div class="section">
          <strong>Despesas</strong>
          <table>
            <tr>
              <th>Descrição</th>
              <th>Valor</th>
            </tr>
            ${order.expenses.map(exp => `
              <tr>
                <td>${exp.description}</td>
                <td>R$ ${exp.amount}</td>
              </tr>
            `).join("")}
          </table>
        </div>

        <div class="section">
          <h3>Total: R$ ${order.billingValue || 0}</h3>
        </div>

      </body>
      </html>
    `;

    // =========================
    // Gerar PDF
    // =========================
    const browser = await puppeteer.launch();
    const page = await browser.newPage();

    await page.setContent(html, { waitUntil: "networkidle0" });

    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true,
    });

    await browser.close();

    // =========================
    // Retornar PDF
    // =========================
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename=ordem-${order.number}.pdf`,
    });

    res.send(pdfBuffer);

  } catch (err) {
    console.error(err);
    res.status(500).json({
      error: "Erro ao gerar PDF",
      detail: err.message,
    });
  }
};

exports.getAllOrders = async (req, res) => {
  try {
    const { clientId, status, assignedTo } = req.query;
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const skip = (page - 1) * limit;

    const where = { tenantId };
    if (clientId) where.clientId = Number(clientId);
    if (status) where.status = status;
    if (assignedTo) where.assignedTo = Number(assignedTo);

    const [orders, total] = await Promise.all([
      prisma.orderService.findMany({
        where,
        include: {
          client: true,
          equipmentList: { include: { equipment: true } },
          technician: true,
          evidences: true,
          notes: true,
          statusHistory: true,
        },
        orderBy: { createdAt: 'desc' }, // confirme o campo correto no seu schema
        skip,
        take: limit,
      }),
      prisma.orderService.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    res.json({
      data: orders,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao listar ordens de serviço' });
  }
};

exports.getOrdersTypes = async (req, res) => {
  const tenantId = req.user?.tenantId;
  if (!tenantId) {
     return res.status(400).json({ error: 'TenantId não encontrado' });
  }
  const where = {
    tenantId,
  };
  const orderTypes = await prisma.orderType.findMany({
    where
  });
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
      statusHistory: true,
      serviceItems: { include: { service: true } },  // ← ADICIONA
      expenses: true                                  // ← ADICIONA
    }
  });
  if (!order) return res.status(404).json({ error: 'Ordem não encontrada.' });
  res.json(order);
};


exports.createOrder = async (req, res) => {
  if (!['ADMIN', 'SALES'].includes(req.user.role)) {
    return res.status(403).send('Acesso negado');
  }

  const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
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
    physicalNumber,
    services = [], // receberá lista de serviços (com serviceId e quantidade)
  } = req.body;

  try {
    // =======================
    // Parte de numeração física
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
          error: 'Configure o próximo número físico em Configurações do Sistema.',
        });
      }
      physicalNumberToSave = String(nextNumber);
      await prisma.systemSetting.upsert({
        where: { key: 'OS_PHYSICAL_NEXT' },
        update: { value: String(nextNumber + 1) },
        create: { key: 'OS_PHYSICAL_NEXT', value: String(nextNumber + 1) },
      });
    }
    const internalNumber = await gerarNumeroOS();
    // =======================

    // Buscar serviços do catálogo para pegar preço padrão
    const serviceIds = services.map((s) => s.serviceId);
    const catalogServices = serviceIds.length
      ? await prisma.service.findMany({
        where: { id: { in: serviceIds } },
      })
      : [];
    const serviceMap = Object.fromEntries(
      catalogServices.map((s) => [s.id, s])
    );
    console.log('🔍 serviceMap:', serviceMap);
    console.log('🔍 services do body:', services);
    // Criar OS com os serviços (OrderServiceItem) já com preço
    const order = await prisma.orderService.create({
      data: {
        tenantId,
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
        serviceItems: {
          create: services.map((s) => {
            const svc = serviceMap[s.serviceId];
            const unit = svc?.price ?? 0;
            const qty = Number(s.quantidade) || 0;
            console.log(`🔧 Criando item: serviceId=${s.serviceId}, unit=${unit}, qty=${qty}, total=${unit * qty}`);
            return {
              service: { connect: { id: s.serviceId } },
              quantity: qty,
              unitPrice: unit,
              totalPrice: unit * qty,
            };
          }),
        },
      },
      include: {
        serviceItems: { include: { service: true } },
        statusHistory: true,
      },
    });

    console.log('✅ OS criada com serviceItems:', JSON.stringify(order.serviceItems, null, 2));

    res.status(201).json(order);
  } catch (err) {
    console.error(err);
    res
      .status(400)
      .json({ error: 'Erro ao criar OS.', detail: err?.message || err });
  }
};


exports.updateOrder = async (req, res) => {
  const id = Number(req.params.id);
  let data = { ...req.body };

  // 🔁 Mapear relações corretamente
  if (data.clientId) {
    data.client = { connect: { id: data.clientId } };
    delete data.clientId;
  }

  if (data.equipmentId) {
    data.equipment = { connect: { id: data.equipmentId } };
    delete data.equipmentId;
  }

  if (data.orderTypeId) {
    data.type = { connect: { id: data.orderTypeId } };
    delete data.orderTypeId;
  }

  // ✅ Corrigir nome do campo JSON
  if (data.checklist) {
    data.checklistResponses = data.checklist;
    delete data.checklist;
  }

  if (data.assignedTo) {
    data.technician = {
      connect: { id: data.assignedTo }
    };
    delete data.assignedTo;
  }

  if (data.reserveItems) {
  data.reservaEstoques = {
    set: [] // ou create / connect dependendo da lógica
  };
  delete data.reserveItems;
}

  // ✅ Garantir formato de data
  if (data.scheduledFor) {
    data.scheduledFor = new Date(data.scheduledFor);
  }

  // 📌 Histórico de status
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
        statusHistory: true,
        expenses: true
      }
    });

    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(400).json({
      error: 'Erro ao atualizar OS.',
      detail: err.message // 👈 melhor que mandar o objeto inteiro
    });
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

  const tenantId = req.user?.tenantId;

  if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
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
        tenantId,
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

// Função auxiliar para gerar número interno da OS
async function gerarNumeroOS() {
  try {
    const last = await prisma.orderService.findFirst({
      orderBy: { id: 'desc' },
    });
    return last ? `OS-${last.id + 1}` : 'OS-1';
  } catch (err) {
    console.error('Erro ao gerar número OS:', err);
    throw new Error('Não foi possível gerar número da OS');
  }
}

