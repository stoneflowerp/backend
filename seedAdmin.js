const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function main() {
  const password = 'gmr056878';
  const hash = await bcrypt.hash(password, 10);

  const tenantId = 6;

  const admin = await prisma.user.upsert({
    where: {
      tenantId_email: {
        tenantId: tenantId,
        email: 'gabriell21022003@gmail.com'
      }
    },
    update: {}, // não precisa atualizar nada no seed
    create: {
      name: 'Gabriel Mariano Teste Tenant',
      email: 'gabriell21022003@gmail.com',
      password: hash,
      role: 'ADMIN',
      tenantId: tenantId
    }
  });

  console.log("\nUsuário ADMIN criado:");
  console.log({
    email: admin.email,
    senha: password,
  });
}

main()
  .then(() => prisma.$disconnect())
  .catch(e => {
    console.error(e);
    prisma.$disconnect();
    process.exit(1);
  });
