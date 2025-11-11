const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// Listar todos equipamentos
exports.getAllEquipments = async (req, res) => {
  const equipments = await prisma.equipment.findMany({
    include: { client: { select: { id: true, name: true } } }
  });
  res.json(equipments);
};

// Listar equipamentos por cliente
exports.getEquipmentsByClient = async (req, res) => {
  const clientId = Number(req.query.clientId || req.params.clientId);
  if (!clientId) return res.status(400).json({ error: 'clientId requerido' });

  const equipments = await prisma.equipment.findMany({
    where: { clientId },
    include: { client: { select: { id: true, name: true } } }
  });
  res.json(equipments);
};

// Buscar um equipamento por ID
exports.getEquipmentById = async (req, res) => {
  const equipment = await prisma.equipment.findUnique({
    where: { id: Number(req.params.id) },
    include: { client: { select: { id: true, name: true } } }
  });
  if (!equipment) return res.status(404).json({ error: 'Equipamento não encontrado' });
  res.json(equipment);
};

// Criar um novo equipamento
exports.createEquipment = async (req, res) => {
  try {
    const { name, model, serial, location, clientId } = req.body;
    const equipment = await prisma.equipment.create({
      data: {
        name,
        model,
        serial,
        location,
        clientId: Number(clientId)
      }
    });
    res.json(equipment);
  } catch (err) {
    console.log(err, 'erro')
    res.status(400).json({ error: 'Erro ao criar equipamento', details: err });
  }
};

// Atualizar equipamento
exports.updateEquipment = async (req, res) => {
  try {
    const { name, model, serial, location, clientId } = req.body;
    const equipment = await prisma.equipment.update({
      where: { id: Number(req.params.id) },
      data: {
        name,
        model,
        serial,
        location,
        clientId: Number(clientId)
      }
    });
    res.json(equipment);
  } catch (err) {
    res.status(400).json({ error: 'Erro ao atualizar equipamento', details: err });
  }
};

// Remover equipamento
exports.deleteEquipment = async (req, res) => {
  try {
    await prisma.equipment.delete({ where: { id: Number(req.params.id) } });
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: 'Erro ao remover equipamento' });
  }
};
