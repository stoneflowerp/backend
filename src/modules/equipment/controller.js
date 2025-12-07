// controllers/equipmentController.js

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// ✅ Obter todos os equipamentos do tenant
exports.getAllEquipments = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    
    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const equipments = await prisma.equipment.findMany({
      where: { tenantId },
      include: {
        client: {
          select: { id: true, name: true }
        }
      },
      orderBy: { name: 'asc' }
    });

    res.json(equipments);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao listar equipamentos' });
  }
};

// ✅ Obter equipamentos por cliente
exports.getEquipmentsByClient = async (req, res) => {
  try {
    const clientId = Number(req.query.clientId || req.params.clientId);
    const tenantId = req.user?.tenantId;

    if (!clientId) {
      return res.status(400).json({ error: 'clientId requerido' });
    }

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se cliente pertence ao tenant
    const client = await prisma.client.findFirst({
      where: { id: clientId, tenantId }
    });

    if (!client) {
      return res.status(404).json({ error: 'Cliente não encontrado' });
    }

    // ✅ Buscar equipamentos do cliente do tenant
    const equipments = await prisma.equipment.findMany({
      where: { clientId, tenantId },
      include: {
        client: {
          select: { id: true, name: true }
        }
      },
      orderBy: { name: 'asc' }
    });

    res.json(equipments);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao buscar equipamentos do cliente' });
  }
};

// ✅ Obter equipamento por ID
exports.getEquipmentById = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const equipmentId = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Buscar equipamento garantindo isolamento por tenant
    const equipment = await prisma.equipment.findFirst({
      where: {
        id: equipmentId,
        tenantId
      },
      include: {
        client: {
          select: { id: true, name: true }
        }
      }
    });

    if (!equipment) {
      return res.status(404).json({ error: 'Equipamento não encontrado' });
    }

    res.json(equipment);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao buscar equipamento' });
  }
};

// ✅ Criar equipamento
exports.createEquipment = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const {
      name,
      tipo,
      brand,
      model,
      serial,
      status,
      location,
      clientId,
      capacidade,
      divisao,
      anoFabricacao,
      registroInmetro,
      dataAquisicao,
      valorCompra,
      fotoUrl,
      ultimaCalibracao,
      proximaCalibracao,
      proximaManutencao,
    } = req.body;

    // ✅ Validar campos obrigatórios
    if (!name || !serial) {
      return res.status(400).json({ 
        error: 'Nome e serial são obrigatórios' 
      });
    }

    // ✅ Verificar se serial é único por tenant
    const existingEquipment = await prisma.equipment.findFirst({
      where: {
        tenantId,
        serial
      }
    });

    if (existingEquipment) {
      return res.status(400).json({ 
        error: 'Já existe um equipamento com este serial nesta empresa' 
      });
    }

    // ✅ Se informou clientId, verificar se cliente pertence ao tenant
    if (clientId) {
      const client = await prisma.client.findFirst({
        where: {
          id: Number(clientId),
          tenantId
        }
      });

      if (!client) {
        return res.status(404).json({ error: 'Cliente não encontrado' });
      }
    }

    // ✅ Criar equipamento com tenantId
    const equipment = await prisma.equipment.create({
      data: {
        tenantId,
        name,
        tipo: tipo || null,
        brand: brand || null,
        model: model || null,
        serial,
        status: status || 'ACTIVE',
        location: location || null,
        clientId: clientId ? Number(clientId) : null,
        capacidade: capacidade || null,
        divisao: divisao || null,
        anoFabricacao: anoFabricacao ? Number(anoFabricacao) : null,
        registroInmetro: registroInmetro || null,
        dataAquisicao: dataAquisicao ? new Date(dataAquisicao) : null,
        valorCompra: valorCompra ? Number(valorCompra) : null,
        fotoUrl: fotoUrl || null,
        ultimaCalibracao: ultimaCalibracao ? new Date(ultimaCalibracao) : null,
        proximaCalibracao: proximaCalibracao ? new Date(proximaCalibracao) : null,
        proximaManutencao: proximaManutencao ? new Date(proximaManutencao) : null,
      },
      include: {
        client: {
          select: { id: true, name: true }
        }
      }
    });

    res.status(201).json(equipment);
  } catch (err) {
    console.error(err);
    res.status(400).json({ 
      error: 'Erro ao criar equipamento', 
      details: err.message 
    });
  }
};

// ✅ Atualizar equipamento
exports.updateEquipment = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const equipmentId = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se equipamento pertence ao tenant
    const existingEquipment = await prisma.equipment.findFirst({
      where: {
        id: equipmentId,
        tenantId
      }
    });

    if (!existingEquipment) {
      return res.status(404).json({ error: 'Equipamento não encontrado' });
    }

    const {
      name,
      tipo,
      brand,
      model,
      serial,
      status,
      location,
      clientId,
      capacidade,
      divisao,
      anoFabricacao,
      registroInmetro,
      dataAquisicao,
      valorCompra,
      fotoUrl,
      ultimaCalibracao,
      proximaCalibracao,
      proximaManutencao,
    } = req.body;

    // ✅ Se alterou serial, verificar unicidade
    if (serial && serial !== existingEquipment.serial) {
      const duplicateSerial = await prisma.equipment.findFirst({
        where: {
          tenantId,
          serial,
          NOT: { id: equipmentId }
        }
      });

      if (duplicateSerial) {
        return res.status(400).json({ 
          error: 'Já existe outro equipamento com este serial nesta empresa' 
        });
      }
    }

    // ✅ Se alterou clientId, validar
    if (clientId && clientId !== existingEquipment.clientId) {
      const client = await prisma.client.findFirst({
        where: {
          id: Number(clientId),
          tenantId
        }
      });

      if (!client) {
        return res.status(404).json({ error: 'Cliente não encontrado' });
      }
    }

    // ✅ Remover campos protegidos
    delete req.body.id;
    delete req.body.createdAt;
    delete req.body.updatedAt;
    delete req.body.tenantId;

    const equipment = await prisma.equipment.update({
      where: { id: equipmentId },
      data: {
        name: name || existingEquipment.name,
        tipo: tipo !== undefined ? tipo : existingEquipment.tipo,
        brand: brand !== undefined ? brand : existingEquipment.brand,
        model: model || existingEquipment.model,
        serial: serial || existingEquipment.serial,
        status: status || existingEquipment.status,
        location: location !== undefined ? location : existingEquipment.location,
        clientId: clientId ? Number(clientId) : existingEquipment.clientId,
        capacidade: capacidade !== undefined ? capacidade : existingEquipment.capacidade,
        divisao: divisao !== undefined ? divisao : existingEquipment.divisao,
        anoFabricacao: anoFabricacao ? Number(anoFabricacao) : existingEquipment.anoFabricacao,
        registroInmetro: registroInmetro !== undefined ? registroInmetro : existingEquipment.registroInmetro,
        dataAquisicao: dataAquisicao ? new Date(dataAquisicao) : existingEquipment.dataAquisicao,
        valorCompra: valorCompra ? Number(valorCompra) : existingEquipment.valorCompra,
        fotoUrl: fotoUrl !== undefined ? fotoUrl : existingEquipment.fotoUrl,
        ultimaCalibracao: ultimaCalibracao ? new Date(ultimaCalibracao) : existingEquipment.ultimaCalibracao,
        proximaCalibracao: proximaCalibracao ? new Date(proximaCalibracao) : existingEquipment.proximaCalibracao,
        proximaManutencao: proximaManutencao ? new Date(proximaManutencao) : existingEquipment.proximaManutencao,
      },
      include: {
        client: {
          select: { id: true, name: true }
        }
      }
    });

    res.json(equipment);
  } catch (err) {
    console.error(err);
    res.status(400).json({ 
      error: 'Erro ao atualizar equipamento', 
      details: err.message 
    });
  }
};

// ✅ Deletar equipamento
exports.deleteEquipment = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const equipmentId = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se equipamento pertence ao tenant
    const equipment = await prisma.equipment.findFirst({
      where: {
        id: equipmentId,
        tenantId
      }
    });

    if (!equipment) {
      return res.status(404).json({ error: 'Equipamento não encontrado' });
    }

    await prisma.equipment.delete({
      where: { id: equipmentId }
    });

    res.json({ success: true, message: 'Equipamento deletado com sucesso' });
  } catch (err) {
    console.error(err);
    res.status(400).json({ 
      error: 'Erro ao remover equipamento',
      details: err.message 
    });
  }
};
