const { fail } = require("../finances/domain");

async function ensureAvailable(tx, document, name) {
  const formatted = document.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  const existing = await tx.tenant.findFirst({ where: { OR: [
    { name }, { subdomain: name }, { domain: name },
    { companyDocument: { in: [document, formatted] } },
  ] }, select: { id: true } });
  if (existing) fail("A empresa já está cadastrada. Entre com a conta existente.", 409);
}

async function provisionTenant(tx, { name, companyName, companyDocument, adminName, adminEmail, passwordHash, ...access }, select) {
  return tx.tenant.create({
    data: {
      name, subdomain: name, companyName, companyDocument, companyEmail: adminEmail,
      ...access,
      users: { create: { name: adminName, email: adminEmail, password: passwordHash, role: "TENANT_ADMIN" } },
    },
    select,
  });
}

module.exports = { ensureAvailable, provisionTenant };
