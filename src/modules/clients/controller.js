// controllers/clientController.js

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

exports.getAllClients = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 5); // limite máximo de 100 por página
    const skip = (page - 1) * limit;

    const where = { tenantId };

    const [clients, total] = await Promise.all([
      prisma.client.findMany({
        where,
        include: {
          addresses: true,
          contacts: true,
          equipment: true,
          leads: true,
          orderServices: true,
        },
        orderBy: { name: 'asc' },
        skip,
        take: limit,
      }),
      prisma.client.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    res.json({
      data: clients,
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
    res.status(500).json({ error: 'Erro ao listar clientes' });
  }
};

exports.getClientById = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const clientId = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const client = await prisma.client.findFirst({
      where: { 
        id: clientId,
        tenantId // ✅ Garantir isolamento por tenant
      },
      include: { 
        addresses: true,
        contacts: true, 
        equipment: true,
        leads: true, 
        orderServices: true 
      }
    });

    if (!client) {
      return res.status(404).json({ error: 'Cliente não encontrado' });
    }

    res.json(client);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao buscar cliente' });
  }
};

// ✅ Criar cliente
exports.createClient = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { addresses, contacts, ...clientData } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Validar documento único por tenant
    const existingClient = await prisma.client.findFirst({
      where: {
        tenantId,
        documento: clientData.documento
      }
    });

    if (existingClient) {
      return res.status(400).json({ error: 'Cliente com este documento já existe' });
    }

    const data = {
      ...clientData,
      tenantId, // ✅ Associar ao tenant
      addresses: addresses ? { create: addresses } : undefined,
      contacts: contacts ? { create: contacts } : undefined,
    };

    const client = await prisma.client.create({
      data,
      include: { addresses: true, contacts: true }
    });

    res.status(201).json(client);
  } catch (err) {
    console.error(err);
    res.status(400).json({ 
      error: 'Erro ao criar cliente', 
      details: err.message 
    });
  }
};

// ✅ Atualizar cliente
exports.updateClient = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const clientId = Number(req.params.id);
    const { leads, orderServices, equipment, ...safeData } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se cliente pertence ao tenant
    const existingClient = await prisma.client.findFirst({
      where: { 
        id: clientId,
        tenantId
      }
    });

    if (!existingClient) {
      return res.status(404).json({ error: 'Cliente não encontrado' });
    }

    // ✅ Remover campos protegidos
    delete safeData.id;
    delete safeData.createdAt;
    delete safeData.updatedAt;
    delete safeData.tenantId;

    const client = await prisma.client.update({
      where: { id: clientId },
      data: safeData,
      include: { addresses: true, contacts: true }
    });

    res.json(client);
  } catch (err) {
    console.error(err);
    res.status(400).json({ 
      error: 'Erro ao atualizar cliente',
      details: err.message 
    });
  }
};

// ✅ Deletar cliente
exports.deleteClient = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const clientId = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se cliente pertence ao tenant
    const existingClient = await prisma.client.findFirst({
      where: { 
        id: clientId,
        tenantId
      }
    });

    if (!existingClient) {
      return res.status(404).json({ error: 'Cliente não encontrado' });
    }

    await prisma.client.delete({
      where: { id: clientId }
    });

    res.json({ success: true, message: 'Cliente deletado' });
  } catch (err) {
    console.error(err);
    res.status(400).json({ 
      error: 'Erro ao deletar cliente',
      details: err.message 
    });
  }
};
