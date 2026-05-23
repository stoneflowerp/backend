const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

async function resolveTenantFromRequest(req) {
  if (req.body?.tenantId) {
    const t = await prisma.tenant.findUnique({ where: { id: req.body.tenantId } });
    if (t) return t;
    throw { status: 400, message: 'tenantId inválido' };
  }

  const sub = req.body?.subdomain || req.headers['x-tenant-subdomain'] || req.headers.host?.split(':')[0]?.split('.')[0];
  if (sub) {
    const t = await prisma.tenant.findUnique({ where: { subdomain: String(sub) } });
    if (t) return t;
    const t2 = await prisma.tenant.findUnique({ where: { domain: String(sub) } });
    if (t2) return t2;
    throw { status: 400, message: 'subdomain inválido' };
  }

  return null;
}

exports.register = async (req, res) => {
  try {
    const { name, email, password, role, tenantId: bodyTenantId, subdomain } = req.body;

    if (!req.user) return res.status(401).send('Não autenticado');

    if (req.user.role !== 'ADMIN' && req.user.role !== 'TENANT_ADMIN') {
      return res.status(403).send('Acesso negado');
    }

    let tenant = null;
    if (req.user.role === 'TENANT_ADMIN') {
      if (!req.user.tenantId) return res.status(400).send('TENANT_ADMIN sem tenantId no token');
      tenant = await prisma.tenant.findUnique({ where: { id: req.user.tenantId } });
      if (!tenant) return res.status(400).send('Tenant do TENANT_ADMIN não encontrado');
    } else {
      try {
        tenant = await resolveTenantFromRequest(req);
      } catch (err) {
        return res.status(err.status || 400).send(err.message || 'Erro ao resolver tenant');
      }
      if (!tenant) return res.status(400).send('Informe tenantId ou subdomain para criar usuário');
    }

    const hash = await bcrypt.hash(password, 8);

    const user = await prisma.user.create({
      data: {
        name,
        email,
        password: hash,
        role,
        tenantId: tenant.id,
      },
      select: { id: true, name: true, email: true, role: true }
    });

    res.status(201).json(user);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: 'Usuário já existe ou dados inválidos.' });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    const t0 = Date.now();

    // 🔥 Busca usuário pelo email + já traz o tenant junto
    const user = await prisma.user.findFirst({
      where: { email },
      include: { tenant: true }
    });

    const t1 = Date.now();

    if (!user) {
      return res.status(401).json({ error: 'Usuário não encontrado.' });
    }

    const t2 = Date.now();

    const senhaValida = await bcrypt.compare(password, user.password);

    const t3 = Date.now();

    console.log('login timing => findUser:', t1 - t0, 'ms | bcrypt:', t3 - t2, 'ms');

    if (!senhaValida) {
      return res.status(401).json({ error: 'Senha inválida.' });
    }

    const tenant = user.tenant;

    if (!tenant) {
  return res.status(500).json({ 
    error: 'Usuário sem tenant vinculado.',
    code: 'TENANT_NOT_FOUND'
  });
}

  if (!tenant.isActive) {
    return res.status(403).json({
      error: 'Conta inativa.',
      code: 'TENANT_INACTIVE'
    });
  }

  const now = new Date();

  const trialValido =
    tenant.trialEndsAt && now <= new Date(tenant.trialEndsAt);

  const periodoPagoValido =
    tenant.currentPeriodEnd && now <= new Date(tenant.currentPeriodEnd);

  if (!trialValido && !periodoPagoValido) {
    return res.status(402).json({
      error: 'Seu período de teste expirou. Regularize sua assinatura para continuar.',
      code: 'SUBSCRIPTION_EXPIRED',
      tenant: {
        id: tenant.id,
        name: tenant.name,
        companyName: tenant.companyName,
        companyEmail: tenant.companyEmail,
        companyPhone: tenant.companyPhone,
        companyDocument: tenant.companyDocument,
        monthlyPrice: tenant.monthlyPrice
      },
      user: {
        id: user.id,
        email: user.email,
        name: user.name
      }
    });
  }

    // 🔐 Geração do token com dados do tenant
    const token = jwt.sign(
      {
        id: user.id,
        role: user.role,
        tenantId: tenant.id,
        tenantName: tenant.name,
        tenantDocument: tenant.companyDocument,
        tenantCompanyName: tenant.companyName
      },
      process.env.JWT_SECRET,
      { expiresIn: '1d' }
    );

    // ✅ Resposta completa
    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        tenantId: tenant.id
      },
      tenant: {
        id: tenant.id,
        name: tenant.name,
        companyName: tenant.companyName,
        companyDocument: tenant.companyDocument,
        companyEmail: tenant.companyEmail,
        companyPhone: tenant.companyPhone,
        timezone: tenant.timezone,
        language: tenant.language
      }
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao processar login' });
  }
};

exports.getMe = async (req, res) => {
  try {
    if (!req.user?.id) return res.status(401).json({ error: 'Não autenticado.' });

    let where = { id: req.user.id };
    if (req.user.tenantId) where.tenantId = req.user.tenantId;

    const user = await prisma.user.findFirst({
      where,
      select: { id: true, name: true, email: true, role: true, tenantId: true }
    });

    if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });

    // ✅ RETORNA também dados do tenant se disponível
    let tenant = null;
    if (user.tenantId) {
      tenant = await prisma.tenant.findUnique({
        where: { id: user.tenantId },
        select: {
          id: true,
          name: true,
          companyName: true,
          companyDocument: true,
          companyEmail: true,
          companyPhone: true,
          timezone: true,
          language: true
        }
      });
    }

    res.json({
      user,
      tenant
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao buscar usuário.' });
  }
};
