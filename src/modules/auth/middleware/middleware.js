import session from "../session.js";
// middleware/auth.js

import jwt from "jsonwebtoken";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function extractTenantFromHost(host) {
  if (!host) return null;
  // host pode ser "subdomain.domain.tld:port" ou "domain.tld"
  const hostOnly = host.split(":")[0];
  const parts = hostOnly.split(".");
  // heurística simples: se tem 3+ partes, a primeira é subdomain
  if (parts.length >= 3) return parts[0];
  return null;
}

export async function resolveTenant(req) {
  // prioriza: body.tenantId > header x-tenant-id > body.subdomain > header x-tenant-subdomain > host subdomain
  let tenantId = req.body?.tenantId || req.headers["x-tenant-id"];

  if (tenantId) {
    tenantId = parseInt(tenantId);
    // ✅ Validar se tenant existe
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
    });
    if (tenant) {
      return { tenantId: tenant.id, tenant, source: "tenantId" };
    }
    return { tenantId: null, source: "tenantId_not_found" };
  }

  const subdomain =
    req.body?.subdomain ||
    req.headers["x-tenant-subdomain"] ||
    extractTenantFromHost(req.headers.host);

  if (subdomain) {
    // busca tenant pelo subdomain
    let tenant = await prisma.tenant.findUnique({
      where: { subdomain: String(subdomain) },
    });

    if (tenant) {
      return { tenantId: tenant.id, tenant, source: "subdomain" };
    }

    // tenta achar por domain também
    tenant = await prisma.tenant.findUnique({
      where: { domain: String(subdomain) },
    });

    if (tenant) {
      return { tenantId: tenant.id, tenant, source: "domain" };
    }

    return { tenantId: null, source: "subdomain_not_found" };
  }

  return { tenantId: null, source: "not_provided" };
}

// ✅ Middleware de autenticação aprimorado
export async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "Token não fornecido.",
      code: "NO_TOKEN",
    });
  }

  if (!process.env.JWT_SECRET)
    return res
      .status(503)
      .json({ error: "Autenticação indisponível", code: "AUTH_UNAVAILABLE" });
  const token = authHeader.slice(7);

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // ✅ Validar que token tem dados obrigatórios
    if (!decoded.id || !decoded.role) {
      return res.status(401).json({
        error: "Token inválido: dados essenciais faltando.",
        code: "INVALID_TOKEN",
      });
    }

    // ✅ Se não tem tenantId no token, tentar resolver pela requisição
    if (!decoded.tenantId) {
      const { tenantId, source } = await resolveTenant(req);

      if (!tenantId) {
        return res.status(400).json({
          error:
            "TenantId não encontrado. Informe tenantId, subdomain ou x-tenant-id header.",
          source,
        });
      }

      decoded.tenantId = tenantId;
    }

    // ✅ Validar que tenant existe
    const tenant = await prisma.tenant.findUnique({
      where: { id: decoded.tenantId },
    });
    if (!tenant) {
      return res.status(404).json({
        error: "Tenant não encontrado.",
        code: "TENANT_NOT_FOUND",
      });
    }

    if (!tenant.isActive) {
      return res.status(403).json({
        error: "Conta inativa.",
        code: "TENANT_INACTIVE",
      });
    }

    const now = new Date();

    const trialValido =
      tenant.trialEndsAt && now <= new Date(tenant.trialEndsAt);
    const periodoPagoValido =
      tenant.currentPeriodEnd && now <= new Date(tenant.currentPeriodEnd);

    if (!trialValido && !periodoPagoValido) {
      const trialExpired = !tenant.currentPeriodEnd && !tenant.lastPaymentAt && !!tenant.trialEndsAt;
      return res.status(402).json({
        error: trialExpired
          ? "Seu período de teste terminou. Regularize sua assinatura para continuar."
          : "Seu acesso expirou. Regularize sua assinatura para continuar.",
        code: "SUBSCRIPTION_EXPIRED",
        accessReason: trialExpired ? "TRIAL_EXPIRED" : "SUBSCRIPTION_EXPIRED",
      });
    }

    // ✅ Validar que usuário ainda existe e é do tenant correto
    const user = await prisma.user.findFirst({
      where: {
        id: decoded.id,
        tenantId: decoded.tenantId,
      },
    });

    if (!user) {
      return res.status(401).json({
        error: "Usuário não encontrado ou não pertence a este tenant.",
        code: "USER_NOT_FOUND",
      });
    }

    if (!["ATIVO", "ACTIVE"].includes(String(user.status).toUpperCase())) {
      return res.status(403).json({
        error: "Usuário inativo ou bloqueado.",
        code: "USER_INACTIVE",
      });
    }
    if (!session.validSession(decoded, user)) {
      return res.status(401).json({
        error: "Entre novamente para continuar.",
        code: "SESSION_REAUTH_REQUIRED",
      });
    }
    // ✅ Setar user no request com todos os dados necessários
    req.user = {
      id: decoded.id,
      role: user.role,
      tenantId: decoded.tenantId,
      tenantName: decoded.tenantName,
      name: user.name,
      email: user.email,
    };

    // ✅ Setar tenant no request também
    req.tenant = tenant;

    next();
  } catch (error) {
    console.error("Erro na autenticação:", error.message);

    if (error.name === "TokenExpiredError") {
      return res.status(401).json({
        error: "Token expirado.",
        code: "TOKEN_EXPIRED",
      });
    }

    return res.status(401).json({
      error: "Token inválido ou expirado.",
      code: "INVALID_TOKEN",
    });
  }
}

// ✅ Middleware de autorização por roles
// middleware/auth.js

export function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: "Não autenticado.",
        code: "NOT_AUTHENTICATED",
      });
    }

    // ✅ Garantir que role é string
    const userRole = String(req.user.role).toUpperCase().trim();

    // ✅ Normalizar e fazer split se tiver vírgulas
    const normalizedRoles = roles
      .map((r) =>
        String(r)
          .split(",")
          .map((x) => x.trim().toUpperCase()),
      )
      .flat(); // Flatten para converter array de arrays em array único

    if (!normalizedRoles.includes(userRole)) {
      return res.status(403).json({
        error: `Acesso negado. Roles necessários: ${normalizedRoles.join(", ")}`,
        code: "FORBIDDEN",
        userRole: userRole,
        receivedRoles: normalizedRoles,
      });
    }

    next();
  };
}

// ✅ Middleware para garantir tenantId
export function requireTenant(req, res, next) {
  if (!req.user?.tenantId) {
    return res.status(400).json({
      error: "TenantId não encontrado no user.",
      code: "NO_TENANT",
    });
  }
  next();
}
