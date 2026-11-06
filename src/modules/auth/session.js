const { createHash } = require("node:crypto");
const jwt = require("jsonwebtoken");
const fingerprint = (passwordHash) =>
  createHash("sha256").update(passwordHash).digest("hex");
function signSession(user, tenant) {
  if (!process.env.JWT_SECRET) throw Error("JWT_SECRET não configurado");
  return jwt.sign(
    {
      id: user.id,
      role: user.role,
      tenantId: user.tenantId,
      tenantName: tenant.name,
      tenantDocument: tenant.companyDocument,
      tenantCompanyName: tenant.companyName,
      authVersion: fingerprint(user.password),
    },
    process.env.JWT_SECRET,
    { expiresIn: "1d" },
  );
}
function validSession(decoded, user) {
  return (
    typeof decoded.authVersion === "string" &&
    decoded.authVersion === fingerprint(user.password)
  );
}
module.exports = { fingerprint, signSession, validSession };
