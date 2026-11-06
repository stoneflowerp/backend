const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcrypt");
const { fail, id } = require("../finances/domain");
const { emailValue } = require("./profileService");
const db = new PrismaClient();
function createCredentialsService(prisma = db, hasher = bcrypt) {
  async function authenticate({ email, password, tenantId, subdomain }) {
    const normalized = emailValue(email);
    if (typeof password !== "string" || !password) fail("Informe a senha");
    const where = { email: { equals: normalized, mode: "insensitive" } };
    if (tenantId !== undefined && tenantId !== null && tenantId !== "")
      where.tenantId = id(tenantId);
    if (subdomain !== undefined) {
      if (typeof subdomain !== "string" || !subdomain.trim())
        fail("Empresa inválida");
      where.tenant = { subdomain: subdomain.trim() };
    }
    const candidates = await prisma.user.findMany({
      where,
      include: { tenant: true },
      orderBy: { id: "asc" },
      take: 21,
    });
    if (candidates.length > 20)
      fail("Informe a empresa para entrar com este e-mail", 409);
    const matches = [];
    for (const candidate of candidates)
      if (await hasher.compare(password, candidate.password))
        matches.push(candidate);
    if (!matches.length) fail("E-mail ou senha inválidos", 401);
    if (matches.length > 1)
      fail(
        "Este acesso existe em mais de uma empresa. Informe a identificação da empresa.",
        409,
      );
    const user = matches[0];
    if (!["ATIVO", "ACTIVE"].includes(String(user.status).toUpperCase()))
      fail("Usuário inativo ou bloqueado", 403);
    return user;
  }
  return { authenticate };
}
module.exports = { ...createCredentialsService(), createCredentialsService };
