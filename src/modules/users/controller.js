const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const bcrypt = require('bcrypt');

// Lista todos os usuários
exports.getAllUsers = async (req, res) => {
  const users = await prisma.user.findMany({
    select: { id: true, name: true, email: true, role: true, status: true, createdAt: true }
  });
  res.json(users);
};

// Busca usuário por ID
exports.getUserById = async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: Number(req.params.id) },
    select: { id: true, name: true, email: true, role: true, createdAt: true }
  });
  if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });
  res.json(user);
};

// Cria novo usuário (role obrigatória, senha criptografada)
exports.createUser = async (req, res) => {
  const { name, email, password, role } = req.body;
  const hash = await bcrypt.hash(password, 10);

  try {
    const user = await prisma.user.create({
      data: { name, email, password: hash, role }
    });
    res.status(201).json({ id: user.id, name: user.name, email: user.email, role: user.role });
  } catch (err) {
    console.log(err)
    res.status(400).json({ error: 'Usuário já existe ou dados inválidos.' });
  }
};

// Atualiza dados do usuário
exports.updateUser = async (req, res) => {
  const { name, email, role } = req.body;
  try {
    const user = await prisma.user.update({
      where: { id: Number(req.params.id) },
      data: { name, email, role }
    });
    res.json(user);
  } catch (err) {
    res.status(400).json({ error: 'Erro ao atualizar usuário.' });
  }
};

// Remove usuário (por id)
exports.deleteUser = async (req, res) => {
  try {
    await prisma.user.delete({ where: { id: Number(req.params.id) } });
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: 'Erro ao remover usuário.' });
  }
};

// No seu controller
exports.getTechnicians = async (req, res) => {
  const technicians = await prisma.user.findMany({
    where: { role: 'TECHNICIAN' },
    select: { id: true, name: true, email: true }
  });
  res.json(technicians);
};
