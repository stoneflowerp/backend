// controllers/equipmentController.js

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// ✅ Obter todos os equipamentos do tenant
exports.getAllEquipments=require('../lists').resource('equipments');

// ✅ Obter equipamentos por cliente
exports.getEquipmentsByClient=require('../lists').resource('equipments');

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

exports.createDevice = async (req, res) => {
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
      imei,
      status,
      // observacoes,
      dataEntrada,
      fotoUrl,
      clientId,
    } = req.body;

    if (!name) {
      return res.status(400).json({
        error: 'Nome do aparelho é obrigatório',
      });
    }

    if (clientId) {
      const client = await prisma.client.findFirst({
        where: {
          id: Number(clientId),
          tenantId,
        },
      });

      if (!client) {
        return res.status(404).json({ error: 'Cliente não encontrado' });
      }
    }

    const device = await prisma.equipment.create({
      data: {
        tenant: {connect: {id: tenantId}},
        name,
        tipo: tipo || null,
        brand: brand || null,
        model: model || null,
        imei: imei || null,
        status: status || 'ACTIVE',
        // observacoes: observacoes || null,
        dataEntrada: dataEntrada ? new Date(dataEntrada) : null,
        fotoUrl: fotoUrl || null,
        client: {connect: {id: clientId}}
      },
      include: {
        client: {
          select: { id: true, name: true },
        },
      },
    });

    res.status(201).json(device);
  } catch (err) {
    console.error(err);
    res.status(400).json({
      error: 'Erro ao criar aparelho',
      details: err.message,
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
      status,
      imei,
      location,
      clientId,
      dataAquisicao,
      valorCompra,
      fotoUrl,
    } = req.body;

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
        status: status || existingEquipment.status,
        location: location !== undefined ? location : existingEquipment.location,
        clientId: clientId ? Number(clientId) : existingEquipment.clientId,
        dataAquisicao: dataAquisicao ? new Date(dataAquisicao) : existingEquipment.dataAquisicao,
        valorCompra: valorCompra ? Number(valorCompra) : existingEquipment.valorCompra,
        fotoUrl: fotoUrl !== undefined ? fotoUrl : existingEquipment.fotoUrl,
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
exports.deleteEquipment=require('../finances/invoiceController').handler(async(req,res)=>{
 const key=require('../finances/domain').id(req.params.id);
 const result=await prisma.equipment.updateMany({where:{id:key,tenantId:req.user.tenantId},data:{status:'INACTIVE'}});if(!result.count)return res.status(404).json({error:'Aparelho não encontrado'});res.json({inactivated:true,message:'Aparelho inativado; histórico preservado'});
});
