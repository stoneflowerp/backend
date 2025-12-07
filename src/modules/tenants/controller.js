const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient()

// routes/tenants.js
exports.listTenants = async (req, res) => {
  try {
    const tenants = await prisma.tenant.findMany({
      where: { status: 'ATIVO' },
      select: {
        id: true,
        name: true,
        companyName: true,
        companyDocument: true
      }
    });
    
    res.json(tenants);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao listar tenants' });
  }
};
