// seed.js
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const tenant = await prisma.tenant.create({
    data: {
      name: 'StoneFlow ADM',
      subdomain: '',
      domain: '',
      status: 'ACTIVE',
      companyName: 'StoneFlowErp',
      companyDocument: '57294520000172',
      companyPhone: '65996875543',
      companyEmail: 'gabriell21022003@gmail.com',
      timezone: 'America/Sao_Paulo',
      language: 'pt-BR',
      trialEndsAt: new Date("2028-12-28T00:00:00Z"),      
      currentPeriodEnd: new Date("2028-12-28T00:00:00Z"),
      isActive: true,
      plan: 'BASIC',
      monthlyPrice: 100.00,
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
