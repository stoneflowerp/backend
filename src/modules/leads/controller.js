const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

exports.getAllLeads = async (req, res) => {
  const leads = await prisma.lead.findMany({ include: { owner: true, notes: true, client: true } });
  res.json(leads);
};

exports.createLead = async (req, res) => {
  const lead = await prisma.lead.create({ data: req.body });
  res.json(lead);
};

exports.updateLead = async (req, res) => {
  const lead = await prisma.lead.update({
    where: { id: Number(req.params.id) },
    data: req.body
  });
  res.json(lead);
};

exports.deleteLead = async (req, res) => {
  await prisma.lead.delete({ where: { id: Number(req.params.id) } });
  res.json({ success: true });
};

exports.updateStatus = async (req, res) => {
  const lead = await prisma.lead.update({
    where: { id: Number(req.params.id) },
    data: { status: req.body.status }
  });
  res.json(lead);
};
