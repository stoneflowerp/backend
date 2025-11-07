const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

exports.createNote = async (req, res) => {
  const note = await prisma.note.create({ data: req.body });
  res.json(note);
};

exports.getNotesByLead = async (req, res) => {
  const notes = await prisma.note.findMany({
    where: { leadId: Number(req.params.leadId) }
  });
  res.json(notes);
};
