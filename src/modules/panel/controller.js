const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const bcrypt = require('bcrypt');

exports.createUserTenant = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    const { name, email, password, role } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Nome, email e senha são obrigatórios' });
    }

    const hash = await bcrypt.hash(password, 10);

    const existingUser = await prisma.user.findFirst({
      where: {
        tenantId,
        email
      }
    });

    if (existingUser) {
      return res.status(400).json({ error: 'Usuário já existe para este tenant' });
    }

    // 👤 criar usuário
    const user = await prisma.user.create({
      data: {
        name,
        email,
        password: hash,
      role: req.user.role === 'TENANT_ADMIN' && role === 'ADMIN' ? 'TENANT_ADMIN' : role || 'TECHNICIAN',
        tenantId
      }
    });

    const { password: _password, ...publicUser } = user;
    res.status(201).json(publicUser);

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao criar usuário' });
  }
};

exports.createTenant = async (req, res) => {
  try {
    const {
      name,
      companyName,
      companyDocument,
      companyPhone,
      companyEmail
    } = req.body;

    // 🔒 validações básicas
    if (!name || !companyName || !companyDocument) {
      return res.status(400).json({
        error: 'Nome, empresa e documento são obrigatórios'
      });
    }

    const existingTenant = await prisma.tenant.findUnique({
      where: { companyDocument }
    });

    if (existingTenant) {
      return res.status(400).json({
        error: 'Já existe um cliente com esse CNPJ'
      });
    }

    const subdomain = name
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/[^a-z0-9]/g, '');

    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + 15);

    const tenant = await prisma.tenant.create({
      data: {
        name,
        subdomain,
        domain: null,
        status: 'TRIAL',

        companyName,
        companyDocument,
        companyPhone,
        companyEmail,

        timezone: 'America/Sao_Paulo',
        language: 'pt-BR',
      }
    });

    res.status(201).json(tenant);

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao criar cliente' });
  }
};
