// controllers/tenantController.js
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const bcrypt = require('bcrypt');


function gerarSubdomain(nomeEmpresa) {
  return nomeEmpresa
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .substring(0, 40);
}

exports.createTenant = async (req, res) => {
  try {
    const {
      name,
      companyName,
      companyDocument,
      companyPhone,
      companyEmail,
      ownerName,
    } = req.body;

    if (!companyName || !companyPhone || !companyEmail) {
      return res.status(400).json({
        message: "Nome da empresa, telefone e e-mail são obrigatórios.",
      });
    }

    const subdomainBase = gerarSubdomain(companyName);

    const tenantExists = await prisma.tenant.findFirst({
      where: {
        OR: [
          { companyEmail },
          companyDocument ? { companyDocument } : undefined,
          { subdomain: subdomainBase },
        ].filter(Boolean),
      },
    });

    if (tenantExists) {
      return res.status(409).json({
        message: "Já existe uma empresa cadastrada com esses dados.",
      });
    }

    const trialEndsAt = new Date();
    trialEndsAt.setDate(trialEndsAt.getDate() + 7);

    const currentPeriodEnd = new Date(trialEndsAt);
    currentPeriodEnd.setMonth(currentPeriodEnd.getMonth() + 1);
    const senhaTemporaria = "12345678";
    const senhaHash = await bcrypt.hash(senhaTemporaria, 10);
    const tenant = await prisma.tenant.create({
      data: {
        name: name || companyName,
        subdomain: subdomainBase,
        domain: "",
        status: "ACTIVE",

        companyName,
        companyDocument: companyDocument || null,
        companyPhone,
        companyEmail,

        timezone: "America/Sao_Paulo",
        language: "pt-BR",

        trialEndsAt,
        currentPeriodEnd,
        isActive: true,

        plan: "BASIC",
        monthlyPrice: 97.0,
        users: {
          create: {
            name: ownerName,
            email: companyEmail,
            password: senhaHash,
            role: "ADMIN",
          },
        },
      },
    });

    return res.status(201).json({
      message: "Tenant criado com sucesso.",
      tenantId: tenant.id,
      subdomain: tenant.subdomain,
      trialEndsAt: tenant.trialEndsAt,
      currentPeriodEnd: tenant.currentPeriodEnd,
    });
  } catch (error) {
    console.error("Erro ao criar tenant:", error);

    return res.status(500).json({
      message: "Erro interno ao criar tenant.",
    });
  }
};