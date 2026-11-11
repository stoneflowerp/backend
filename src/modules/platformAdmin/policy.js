const PRINCIPAL_TENANT_ID = 1;

function isPlatformAdmin(user) {
  return user?.tenantId === PRINCIPAL_TENANT_ID && user.role === "ADMIN";
}

function requirePlatformAdmin(req, res, next) {
  if (!isPlatformAdmin(req.user))
    return res.status(403).json({ error: "A gestão de empresas é exclusiva dos administradores da empresa principal." });
  next();
}

function canManageUserRole(actor, ...roles) {
  return actor.tenantId !== PRINCIPAL_TENANT_ID || isPlatformAdmin(actor) || !roles.includes("ADMIN");
}

module.exports = { PRINCIPAL_TENANT_ID, isPlatformAdmin, requirePlatformAdmin, canManageUserRole };
