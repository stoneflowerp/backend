const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

/**
 * Criação de usuário protegida por role ADMIN.
 */
exports.register = async (req, res) => {
  const { name, email, password, role } = req.body;
  // Protege cadastro para apenas ADMIN fazer
  if (req.user?.role !== 'ADMIN') return res.status(403).send('Acesso negado');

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

/**
 * Login - retorna JWT, necessário para outros endpoints seguros.
 */
exports.login = async (req, res) => {
  const { email, password } = req.body;
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return res.status(401).json({ error: 'Usuário não encontrado.' });

  const senhaValida = await bcrypt.compare(password, user.password);
  if (!senhaValida) return res.status(401).json({ error: 'Senha inválida.' });

  // Garante que o segredo JWT está definido
  if (!process.env.JWT_SECRET) {
    return res.status(500).json({ error: 'JWT_SECRET não configurado no .env.' });
  }

  const token = jwt.sign(
    { id: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '1d' }
  );
  res.json({
    token,
    user: { id: user.id, name: user.name, email: user.email, role: user.role }
  });
};

/**
 * Retorna info do usuário autenticado.
 */
exports.getMe = async (req, res) => {
  if (!req.user?.id) return res.status(401).json({ error: 'Não autenticado.' });

  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: { id: true, name: true, email: true, role: true }
  });
  if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });
  res.json(user);
};
