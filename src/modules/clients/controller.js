const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

exports.getAllClients = async (req, res) => {
  const clients = await prisma.client.findMany({
    orderBy: {
      name: 'asc',
    },
  });
  res.json(clients);
};

exports.getClientById = async (req, res) => {
  const client = await prisma.client.findUnique({
    where: { id: Number(req.params.id) },
    include: { leads: true, orderServices: true }
  });
  res.json(client);
};

exports.createClient = async (req, res) => {
  const { addresses, contacts, ...clientData } = req.body;
  const data = {
    ...clientData,
    addresses: addresses ? { create: addresses } : undefined,
    contacts: contacts ? { create: contacts } : undefined,
  };

  try {
    const client = await prisma.client.create({ data, include: { addresses: true, contacts: true } });
    res.json(client);
  } catch (err) {
    console.log(err);
    res.status(400).json({ error: 'Erro ao criar cliente', details: err });
  }
};


exports.updateClient = async (req, res) => {
  const { leads, orderServices, equipment, ...safeData } = req.body;
  delete safeData.id;
  delete safeData.createdAt;
  delete safeData.updatedAt;

  const client = await prisma.client.update({
    where: { id: Number(req.params.id) },
    data: safeData
  });
  res.json(client);
};

exports.deleteClient = async (req, res) => {
  await prisma.client.delete({ where: { id: Number(req.params.id) } });
  res.json({ success: true });
};

