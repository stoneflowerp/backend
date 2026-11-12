const jwt = require("jsonwebtoken");
const { createHmac } = require("node:crypto");
const { fail } = require("../finances/domain");
const { fingerprint } = require("../auth/session");
const audience = "stoneflow-abacatepay-renewal";
const signingKey = () => {
  if (!process.env.JWT_SECRET) fail("Pagamento indisponível.", 503);
  return createHmac("sha256", process.env.JWT_SECRET).update(audience).digest();
};
const canRenew = user => ["ADMIN", "TENANT_ADMIN"].includes(user.role);
function sign(user) {
  return jwt.sign({ tenant: user.tenantId, version: fingerprint(user.password) }, signingKey(), {
    audience, subject: String(user.id), expiresIn: "15m", algorithm: "HS256",
  });
}
function verify(token) {
  if (typeof token !== "string" || token.length > 2048) fail("Entre novamente para regularizar a assinatura.", 401);
  try {
    return jwt.verify(token, signingKey(), { audience, algorithms: ["HS256"] });
  } catch {
    fail("O acesso à cobrança expirou. Entre novamente para regularizar a assinatura.", 401);
  }
}
module.exports = { sign, verify, canRenew };
