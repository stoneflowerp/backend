const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// Listar todos os serviços
exports.getAllServices = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }
    const services = await prisma.service.findMany({
      where: { tenantId },
      orderBy: { name: 'asc' },
    });
    return res.json(services);
  } catch (err) {
    console.error('Erro ao listar serviços:', err);
    return res.status(500).json({ error: 'Erro ao listar serviços' });
  }
};

// Buscar serviço por ID
exports.getServiceById = async (req, res) => {
  const id = Number(req.params.id);
  const tenantId = req.user?.tenantId;
  if (!tenantId) {
    return res.status(400).json({ error: 'TenantId não encontrado' });
  }
  try {
    const service = await prisma.service.findUnique({ where: { id, tenantId } });
    if (!service) return res.status(404).json({ error: 'Serviço não encontrado' });
    return res.json(service);
  } catch (err) {
    console.error('Erro ao buscar serviço:', err);
    return res.status(500).json({ error: 'Erro ao buscar serviço' });
  }
};

// Criar novo serviço
exports.createService = async (req, res) => {
  if (!['ADMIN'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Acesso negado' });
  }

  const { name, description, category, price, duration, active } = req.body;

  if (!name || name.trim().length < 3) {
    return res.status(400).json({ error: 'Nome do serviço é obrigatório e deve ter pelo menos 3 caracteres' });
  }

  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }
    const existing = await prisma.service.findFirst({
      where: { name: { equals: name, mode: 'insensitive' }, tenantId },
    });
    if (existing) {
      return res.status(409).json({ error: 'Já existe um serviço com este nome' });
    }

    const newService = await prisma.service.create({
      data: {
        tenantId,
        name,
        description: description || null,
        category: category || null,
        price: price ? parseFloat(price) : null,
        duration: duration ? parseInt(duration) : null,
        active: active !== undefined ? active : true,
      },
    });
    return res.status(201).json(newService);
  } catch (err) {
    console.error('Erro ao criar serviço:', err);
    return res.status(500).json({ error: 'Erro ao criar serviço' });
  }
};

// Atualizar serviço
exports.updateService = async (req, res) => {
  if (!['ADMIN'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Acesso negado' });
  }

  const id = Number(req.params.id);
  const { name, description, category, price, duration, active } = req.body;

  try {
    // Verifica se serviço existe
    const serviceExists = await prisma.service.findUnique({ where: { id } });
    if (!serviceExists) return res.status(404).json({ error: 'Serviço não encontrado' });

    const updatedService = await prisma.service.update({
      where: { id },
      data: {
        name: name || serviceExists.name,
        description: description !== undefined ? description : serviceExists.description,
        category: category !== undefined ? category : serviceExists.category,
        price: price !== undefined ? parseFloat(price) : serviceExists.price,
        duration: duration !== undefined ? parseInt(duration) : serviceExists.duration,
        active: active !== undefined ? active : serviceExists.active,
      },
    });
    return res.json(updatedService);
  } catch (err) {
    console.error('Erro ao atualizar serviço:', err);
    return res.status(500).json({ error: 'Erro ao atualizar serviço' });
  }
};

// Excluir ou desativar serviço (soft delete)
exports.deleteService = async (req, res) => {
  if (req.user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Acesso negado' });
  }
  const id = Number(req.params.id);
  try {
    // Verifica se há vínculos em Ordens
    const inUseCount = await prisma.orderServiceItem.count({ where: { serviceId: id } });
    if (inUseCount > 0) {
      // Desativar em vez de excluir
      await prisma.service.update({ where: { id }, data: { active: false } });
      return res.json({ message: 'Serviço desativado por estar em uso.' });
    }
    // Senão, deleta
    await prisma.service.delete({ where: { id } });
    return res.json({ message: 'Serviço excluído com sucesso' });
  } catch (err) {
    console.error('Erro ao excluir serviço:', err);
    return res.status(500).json({ error: 'Erro ao excluir serviço' });
  }
};
