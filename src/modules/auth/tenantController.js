const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

exports.createTenant = async (req, res) => {
  try {
    const {
      name,
      subdomain,
      domain,
      status,
      companyName,
      companyDocument,
      companyPhone,
      companyEmail,
      timezone,
      language
    } = req.body;

    // Validações obrigatórias
    if (!name) return res.status(400).json({ error: "O campo 'name' é obrigatório." });
    if (!companyName) return res.status(400).json({ error: "O campo 'companyName' é obrigatório." });
    if (!companyDocument) return res.status(400).json({ error: "O campo 'companyDocument' é obrigatório." });

    // Checagem de duplicações
    const existentes = await prisma.tenant.findFirst({
      where: {
        OR: [
          { name },
          { subdomain },
          { domain },
          { companyDocument }
        ]
      }
    });

    if (existentes) {
      return res.status(400).json({
        error: "Já existe um tenant com o mesmo nome, subdomínio, domínio ou documento."
      });
    }

    // Criação do tenant
    const tenant = await prisma.tenant.create({
      data: {
        name,
        subdomain,
        domain,
        status: status || 'ATIVO',
        companyName,
        companyDocument,
        companyPhone,
        companyEmail,
        timezone: timezone || "America/Sao_Paulo",
        language: language || "pt-BR"
      }
    });

    return res.status(201).json({
      message: "Tenant criado com sucesso!",
      tenant
    });

  } catch (error) {
    console.error("Erro ao criar tenant:", error);

    // Erro Prisma de índice único
    if (error.code === "P2002") {
      return res.status(400).json({
        error: `Valor duplicado no campo único: ${error.meta.target}`
      });
    }

    return res.status(500).json({ error: "Erro interno ao criar tenant." });
  }
};
