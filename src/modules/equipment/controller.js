const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

exports.getAllEquipments = async (req, res) => {
  const equipments = await prisma.equipment.findMany({
    include: { client: { select: { id: true, name: true } } }
  });
  res.json(equipments);
};

exports.getEquipmentsByClient = async (req, res) => {
  const clientId = Number(req.query.clientId || req.params.clientId);
  if (!clientId) return res.status(400).json({ error: 'clientId requerido' });

  const equipments = await prisma.equipment.findMany({
    where: { clientId },
    include: { client: { select: { id: true, name: true } } }
  });
  res.json(equipments);
};

exports.getEquipmentById = async (req, res) => {
  const equipment = await prisma.equipment.findUnique({
    where: { id: Number(req.params.id) },
    include: { client: { select: { id: true, name: true } } }
  });
  if (!equipment) return res.status(404).json({ error: 'Equipamento não encontrado' });
  res.json(equipment);
};

exports.createEquipment = async (req, res) => {
  try {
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

    const equipment = await prisma.equipment.create({
      data: {
        name,
        tipo: tipo || null,
        brand: brand || null,
        model,
        serial,
        status: status || 'ACTIVE',
        location: location || null,
        clientId: clientId ? Number(clientId) : null,

        capacidade: capacidade || null,
        divisao: divisao || null,
        anoFabricacao: anoFabricacao ? Number(anoFabricacao) : null,
        registroInmetro: registroInmetro || null,

        dataAquisicao: dataAquisicao
          ? new Date(dataAquisicao)
          : null,
        valorCompra: valorCompra ? Number(valorCompra) : null,
        fotoUrl: fotoUrl || null,

        ultimaCalibracao: ultimaCalibracao
          ? new Date(ultimaCalibracao)
          : null,
        proximaCalibracao: proximaCalibracao
          ? new Date(proximaCalibracao)
          : null,
        proximaManutencao: proximaManutencao
          ? new Date(proximaManutencao)
          : null,
      },
    });

    res.json(equipment);
  } catch (err) {
    console.error(err, 'erro');
    res
      .status(400)
      .json({ error: 'Erro ao criar equipamento', details: err });
  }
};

exports.updateEquipment = async (req, res) => {
  try {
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

    const equipment = await prisma.equipment.update({
      where: { id: Number(req.params.id) },
      data: {
        name,
        tipo: tipo || null,
        brand: brand || null,
        model,
        serial,
        status: status || 'ACTIVE',
        location: location || null,
        clientId: clientId ? Number(clientId) : null,

        capacidade: capacidade || null,
        divisao: divisao || null,
        anoFabricacao: anoFabricacao ? Number(anoFabricacao) : null,
        registroInmetro: registroInmetro || null,

        dataAquisicao: dataAquisicao
          ? new Date(dataAquisicao)
          : null,
        valorCompra: valorCompra ? Number(valorCompra) : null,
        fotoUrl: fotoUrl || null,

        ultimaCalibracao: ultimaCalibracao
          ? new Date(ultimaCalibracao)
          : null,
        proximaCalibracao: proximaCalibracao
          ? new Date(proximaCalibracao)
          : null,
        proximaManutencao: proximaManutencao
          ? new Date(proximaManutencao)
          : null,
      },
    });

    res.json(equipment);
  } catch (err) {
    console.error(err);
    res
      .status(400)
      .json({ error: 'Erro ao atualizar equipamento', details: err });
  }
};

exports.deleteEquipment = async (req, res) => {
  try {
    await prisma.equipment.delete({ where: { id: Number(req.params.id) } });
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: 'Erro ao remover equipamento' });
  }
};
