const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient()

// routes/tenants.js
exports.listTenants = async (req, res) => {
  try {
    const tenants = await prisma.tenant.findMany({
      where: { status: 'ACTIVE' }
    });
    
    res.json(tenants);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao listar tenants' });
  }
};

exports.createTenant = async (req, res) => {
  try {
    const tenant = await prisma.tenant.create({
      data: req.body
    });

    return res.status(201).json(tenant);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Erro ao criar tenant' });
  }
};
