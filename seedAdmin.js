const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function main() {
  const password = '12345678';
  const hash = await bcrypt.hash(password, 10);

  const tenantId = 1;

  const admin = await prisma.user.upsert({
    where: {
      tenantId_email: {
        tenantId: tenantId,
        email: 'gabriell21022003@gmail.com'
      }
    },
    update: {},
    create: {
      name: 'Gabriel Rocha',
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
