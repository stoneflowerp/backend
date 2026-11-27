const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { canManageUserRole } = require("../platformAdmin/policy");

async function resolveTenantFromRequest(req) {
  if (req.body?.tenantId) {
    const t = await prisma.tenant.findUnique({
      where: { id: req.body.tenantId },
    });
    if (t) return t;
    throw { status: 400, message: "tenantId inválido" };
  }

  const sub =
    req.body?.subdomain ||
    req.headers["x-tenant-subdomain"] ||
    req.headers.host?.split(":")[0]?.split(".")[0];
  if (sub) {
    const t = await prisma.tenant.findUnique({
      where: { subdomain: String(sub) },
    });
    if (t) return t;
    const t2 = await prisma.tenant.findUnique({
      where: { domain: String(sub) },
    });
    if (t2) return t2;
    throw { status: 400, message: "subdomain inválido" };
  }

  return null;
}

exports.register = async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      role,
      tenantId: bodyTenantId,
      subdomain,
    } = req.body;

    if (!req.user) return res.status(401).send("Não autenticado");

    if (req.user.role !== "ADMIN" && req.user.role !== "TENANT_ADMIN") {
      return res.status(403).send("Acesso negado");
    }
    if (!canManageUserRole(req.user, role))
      return res.status(403).json({ error: "Acesso negado ao perfil de administração da plataforma." });

    let tenant = null;
    if (req.user.role === "TENANT_ADMIN") {
      if (!req.user.tenantId)
        return res.status(400).send("TENANT_ADMIN sem tenantId no token");
      tenant = await prisma.tenant.findUnique({
        where: { id: req.user.tenantId },
      });
      if (!tenant)
        return res.status(400).send("Tenant do TENANT_ADMIN não encontrado");
    } else {
      try {
        tenant = await resolveTenantFromRequest(req);
      } catch (err) {
        return res
          .status(err.status || 400)
          .send(err.message || "Erro ao resolver tenant");
      }
      if (!tenant)
        return res
          .status(400)
          .send("Informe tenantId ou subdomain para criar usuário");
      if (tenant.id !== req.user.tenantId)
        return res.status(403).json({ error: "Acesso negado à empresa." });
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
      select: { id: true, name: true, email: true, role: true },
    });

    res.status(201).json(user);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: "Usuário já existe ou dados inválidos." });
  }
};

exports.login = async (req, res) => {
  try {
    const { fail } = require("../finances/domain");
    const user = await require("./credentialsService").authenticate(req.body);
    const tenant = user.tenant;
    if (!tenant || !tenant.isActive) fail("Empresa inativa", 403);
    const now = new Date(),
      trialValido = tenant.trialEndsAt && now <= new Date(tenant.trialEndsAt),
      periodoPagoValido =
        tenant.currentPeriodEnd && now <= new Date(tenant.currentPeriodEnd);
    if (!trialValido && !periodoPagoValido) {
      const gateway = require("../abacatePay/gateway");
      const abacatePay = gateway.configuration();
      const abacateAvailable = abacatePay && gateway.canServeTenant(abacatePay, tenant.id);
      const { canRenew, sign } = require("../abacatePay/renewalToken");
      const { trialExpired, renewalPrice } = require("../abacatePay/service");
      const isTrial = trialExpired(tenant);
      let billing = process.env.ASAAS_ENVIRONMENT || abacateAvailable
        ? await require("../monthlyPayment/service").billingLink(tenant.id)
        : { managed: false, url: null };
      if (!billing.managed && abacateAvailable) billing = {
        provider: "abacatepay",
        managed: true,
        testMode: abacatePay.devMode,
        amountCents: renewalPrice(tenant),
        ...(canRenew(user) && { token: sign(user) }),
      };
      if (!canRenew(user)) billing.url = null;
      res.set("Cache-Control", "no-store");
      return res.status(402).json({
        error: isTrial ? "Seu período de teste terminou. Regularize sua assinatura." : "Seu acesso expirou. Regularize sua assinatura.",
        code: "SUBSCRIPTION_EXPIRED",
        accessReason: isTrial ? "TRIAL_EXPIRED" : "SUBSCRIPTION_EXPIRED",
        tenant: {
          id: tenant.id,
          name: tenant.name,
          companyName: tenant.companyName,
          companyEmail: tenant.companyEmail,
          companyPhone: tenant.companyPhone,
          companyDocument: tenant.companyDocument,
          monthlyPrice: tenant.monthlyPrice,
        },
        user: { id: user.id, email: user.email, name: user.name },
        billing,
      });
    }
    const token = require("./session").signSession(user, tenant);
    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        tenantId: user.tenantId,
      },
      tenant: {
        id: tenant.id,
        name: tenant.name,
        companyName: tenant.companyName,
        companyDocument: tenant.companyDocument,
        companyEmail: tenant.companyEmail,
        companyPhone: tenant.companyPhone,
        timezone: tenant.timezone,
        language: tenant.language,
      },
    });
  } catch (error) {
    if (!error.status) console.error("Erro ao processar login");
    res.status(error.status || 500).json({
      error: error.status ? error.message : "Erro ao processar login",
    });
  }
};

exports.getMe = async (req, res) => {
  try {
    if (!req.user?.id)
      return res.status(401).json({ error: "Não autenticado." });

    let where = { id: req.user.id };
    if (req.user.tenantId) where.tenantId = req.user.tenantId;

    const user = await prisma.user.findFirst({
      where,
      select: { id: true, name: true, email: true, role: true, tenantId: true },
    });

    if (!user)
      return res.status(404).json({ error: "Usuário não encontrado." });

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
          language: true,
        },
      });
    }

    res.json({
      user,
      tenant,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erro ao buscar usuário." });
  }
};
