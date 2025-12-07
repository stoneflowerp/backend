// seed.js
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const tenant = await prisma.tenant.create({
    data: {
      name: 'Stone Tech',
      subdomain: '',
      domain: '',
      status: 'ATIVO',
      companyName: 'StoneFlow ERP',
      companyDocument: '57294520000171',
      companyPhone: '65996875543',
      companyEmail: 'gabriell21022003@gmail.com',
      timezone: 'America/Sao_Paulo',
      language: 'pt-BR',
    },
  });
  console.log('Tenant criado:', tenant);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
