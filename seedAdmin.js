const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function main() {
  const password = 'Johnfrusciante1@';
  const hash = await bcrypt.hash(password, 10);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@empresa.com' },
    update: {},
    create: {
      name: 'Gabriel Mariano Rocha',
      email: 'gabriell21022003@gmail.com',
      password: hash,
      role: 'ADMIN'
    }
  });

  console.log('Usuário ADMIN criado:');
  console.log({ email: admin.email, senha: password });
}

main()
  .then(() => prisma.$disconnect())
  .catch(e => {
    console.error(e);
    prisma.$disconnect();
    process.exit(1);
  });
