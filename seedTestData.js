/* Dados fictícios para desenvolvimento. Nunca lê automaticamente o .env da aplicação. */
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { parseArgs } = require("node:util");
const { fakerPT_BR: faker } = require("@faker-js/faker");

const DEFAULT_PASSWORD = "StoneFlowTeste@123";
const DAY = 86400000;
const ROLES = ["TENANT_ADMIN", "ADMIN", "TECHNICIAN", "SALES", "USER"];
const SCENARIOS = [
  "OPEN",
  "IN_PROGRESS",
  "PENDING",
  "ISSUED",
  "PARTIAL_OVERDUE",
  "PAID",
  "CANCELED",
  "DRAFT",
  "CANCELED_INVOICE",
  "OVERDUE",
];
const defaults = {
  clients: 150,
  users: 12,
  equipments: 240,
  items: 120,
  orders: 120,
  leads: 40,
  seed: 42,
  runId: "demo",
};
const money = (cents) => cents / 100;
const digits = (length) =>
  Array.from({ length }, () => faker.number.int({ min: 0, max: 9 })).join("");
function documentDigit(base, weights) {
  const sum = [...base].reduce(
    (total, n, i) => total + Number(n) * weights[i],
    0,
  );
  const r = sum % 11;
  return String(r < 2 ? 0 : 11 - r);
}
function cpf() {
  let base = digits(9);
  if (new Set(base).size === 1) base = "1" + base.slice(1);
  base += documentDigit(base, [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  return base + documentDigit(base, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
}
function cnpj(base = digits(12)) {
  base += documentDigit(base, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return base + documentDigit(base, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
}
function imei(base) {
  const sum = [...base].reduce((total, n, i) => {
    let value = Number(n) * (i % 2 ? 2 : 1);
    return total + (value > 9 ? value - 9 : value);
  }, 0);
  return base + String((10 - (sum % 10)) % 10);
}
function optionsFrom(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      help: { type: "boolean" },
      apply: { type: "boolean" },
      "dry-run": { type: "boolean" },
      "env-file": { type: "string" },
      "allow-remote-test-database": { type: "boolean" },
      "tenant-id": { type: "string" },
      "run-id": { type: "string" },
      date: { type: "string" },
      ...Object.fromEntries(
        [
          "clients",
          "users",
          "equipments",
          "items",
          "orders",
          "leads",
          "seed",
        ].map((name) => [name, { type: "string" }]),
      ),
    },
  });
  const options = {
    ...defaults,
    apply: !!values.apply,
    help: !!values.help,
    envFile: values["env-file"] || ".env.test",
    allowRemote: !!values["allow-remote-test-database"],
    runId: values["run-id"] || defaults.runId,
  };
  if (values.apply && values["dry-run"])
    throw Error("Use --apply ou --dry-run, não ambos.");
  if (values["tenant-id"] !== undefined) {
    const id = Number(values["tenant-id"]);
    if (!/^\d+$/.test(values["tenant-id"]) || !Number.isInteger(id) ||
        id < 1 || id > 2147483647)
      throw Error("--tenant-id deve ser um ID inteiro positivo.");
    options.tenantId = id;
  }
  if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(options.runId))
    throw Error(
      "--run-id deve ter até 32 caracteres: letras minúsculas, números e hífen.",
    );
  for (const name of [
    "clients",
    "users",
    "equipments",
    "items",
    "orders",
    "leads",
    "seed",
  ]) {
    if (values[name] !== undefined) {
      if (!/^\d+$/.test(values[name])) throw Error(`--${name} inválido`);
      options[name] = Number(values[name]);
    }
    const min =
      name === "users" ? 5 : ["orders", "leads", "seed"].includes(name) ? 0 : 1;
    const max = name === "seed" ? 2147483647 : name === "users" ? 250 : 5000;
    if (
      !Number.isSafeInteger(options[name]) ||
      options[name] < min ||
      options[name] > max
    )
      throw Error(`--${name} deve estar entre ${min} e ${max}.`);
  }
  const day =
    values.date ||
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  options.referenceDate = new Date(day + "T00:00:00-03:00");
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    Number.isNaN(options.referenceDate.getTime()) ||
    options.referenceDate.toISOString().slice(0, 10) !== day ||
    options.referenceDate > new Date()
  )
    throw Error(
      "--date deve ser uma data válida, hoje ou anterior, no formato YYYY-MM-DD.",
    );
  return options;
}
function buildPlan(options) {
  const batch = options.tenantId ? ` [Faker ${options.runId}]` : "";
  faker.seed(options.tenantId
    ? [options.seed, options.tenantId, ...Array.from(options.runId, char => char.charCodeAt(0))]
    : options.seed);
  faker.setDefaultRefDate(options.referenceDate);
  const docs = new Set();
  const uniqueDocument = (kind) => {
    let value;
    do {
      value = kind === "PF" ? cpf() : cnpj();
    } while (docs.has(value));
    docs.add(value);
    return value;
  };
  const digest = [
    ...createHash("sha256")
      .update(options.runId + ":" + options.seed)
      .digest("hex"),
  ]
    .map((n) => parseInt(n, 16) % 10)
    .join("");
  const tenant = {
    name: "faker-" + options.runId,
    companyName: `StoneFlow — TESTES FAKER (${options.runId})`,
    companyDocument: cnpj("99" + digest.slice(0, 10)),
    companyEmail: `empresa-${options.runId}@example.test`,
    subdomain: "faker-" + options.runId,
  };
  const users = Array.from({ length: options.users }, (_, i) => ({
    name: faker.person.fullName(),
    email: `${["admin", "supervisor", "tecnico", "vendas", "usuario"][i] || "usuario-" + (i + 1)}-${options.runId}@example.test`,
    role: ROLES[i % ROLES.length],
    status: "Ativo",
    commissionPercent: i % ROLES.length === 2 ? 0.05 : 0,
  }));
  const clients = Array.from({ length: options.clients }, (_, i) => {
    const tipoPessoa = i % 3 === 0 ? "PJ" : "PF",
      name =
        tipoPessoa === "PJ" ? faker.company.name() : faker.person.fullName();
    return {
      name,
      tipoPessoa,
      documento: uniqueDocument(tipoPessoa),
      razaoSocial: tipoPessoa === "PJ" ? name : null,
      email: `cliente-${String(i + 1).padStart(4, "0")}-${options.runId}@example.test`,
      phone: "1190000" + String(i + 1).padStart(4, "0"),
      status: "ATIVO",
      origem: "OUTROS",
      notes: "DADO FICTÍCIO — seedTestData.js",
      address: {
        street: faker.location.streetAddress(),
        number: String(faker.number.int({ min: 1, max: 999 })),
        city: faker.location.city(),
        state: faker.location.state({ abbreviated: true }),
        zipCode: digits(8),
      },
      contact: {
        name: faker.person.fullName(),
        email: `contato-${i + 1}-${options.runId}@example.test`,
        position: "Contato de teste",
      },
    };
  });
  const models = [
    ["Samsung", "Galaxy A54"],
    ["Apple", "iPhone 13"],
    ["Motorola", "Moto G84"],
    ["Xiaomi", "Redmi Note 12"],
    ["Dell", "Inspiron"],
    ["Lenovo", "IdeaPad"],
  ];
  const equipments = Array.from({ length: options.equipments }, (_, i) => {
    const [brand, model] = faker.helpers.arrayElement(models);
    return {
      clientIndex: i % clients.length,
      name: `Aparelho de teste ${i + 1} — ${model}`,
      brand,
      model,
      tipo: ["Dell", "Lenovo"].includes(brand) ? "Notebook" : "Celular",
      imei: imei("99" + digest.slice(0, 6) + String(i).padStart(6, "0")),
      status: "ACTIVE",
    };
  });
  const services = [
    "Diagnóstico",
    "Troca de tela",
    "Troca de bateria",
    "Limpeza técnica",
    "Reparo de conector",
    "Atualização de sistema",
    "Reparo de placa",
    "Troca de teclado",
    "Instalação de SSD",
    "Recuperação de sistema",
    "Teste de componentes",
    "Manutenção preventiva",
  ].map((name, i) => ({
    name: `${String(i + 1).padStart(2, "0")} — ${name}${batch}`,
    description: "Serviço fictício para testes",
    category: "Assistência técnica",
    price: money(faker.number.int({ min: 5000, max: 45000 })),
    duration: faker.helpers.arrayElement([30, 60, 90, 120]),
    active: true,
  }));
  const orders = Array.from({ length: options.orders }, (_, i) => {
    const equipmentIndex = i % equipments.length,
      serviceIndex = i % services.length;
    return {
      scenario: SCENARIOS[i % SCENARIOS.length],
      equipmentIndex,
      clientIndex: equipments[equipmentIndex].clientIndex,
      itemIndex: i % options.items,
      quantity: faker.number.int({ min: 1, max: 3 }),
      serviceIndex,
      description:
        faker.helpers.arrayElement([
          "Não liga",
          "Tela danificada",
          "Bateria descarregando rapidamente",
          "Conector com mau contato",
          "Aquecimento durante uso",
        ]) + " — TESTE FAKER",
      createdAt: new Date(
        options.referenceDate.getTime() -
          faker.number.int({ min: 10, max: 60 }) * DAY,
      ),
      expense:
        i % 3 === 0 ? money(faker.number.int({ min: 1000, max: 5000 })) : 0,
    };
  });
  const demand = Array(options.items).fill(0);
  for (const order of orders)
    if (order.scenario !== "CANCELED")
      demand[order.itemIndex] += order.quantity;
  const items = Array.from({ length: options.items }, (_, i) => ({
    nome: `Peça de teste ${String(i + 1).padStart(4, "0")} — ${faker.helpers.arrayElement(["Tela", "Bateria", "Conector", "Cabo", "Teclado", "SSD"])}`,
    descricao: "Material fictício para testes",
    sku: `FAKER-${options.tenantId ? options.runId + "-" : ""}${String(i + 1).padStart(5, "0")}`,
    categoria: "Peças",
    unidade: "un",
    quantidade:
      demand[i] + (i % 4 === 0 ? 3 : faker.number.int({ min: 25, max: 80 })),
    estoqueMinimo: 5,
    locationIndex: i % 3,
  }));
  const leads = Array.from({ length: options.leads }, (_, i) => ({
    clientIndex: i % clients.length,
    status: ["NEW", "CONTACTED", "NEGOTIATION", "PROPOSAL", "WON", "LOST"][
      i % 6
    ],
    title: `Oportunidade de teste ${i + 1}`,
    value: money(faker.number.int({ min: 10000, max: 250000 })),
    notes: faker.lorem.sentence(),
  }));
  return { tenant, users, clients, equipments, services, items, orders, leads };
}
function readTestEnvironment(options, environment = process.env) {
  const filename = path.resolve(__dirname, options.envFile);
  const fromFile = fs.existsSync(filename)
    ? require("dotenv").parse(fs.readFileSync(filename))
    : {};
  if (
    environment.NODE_ENV === "production" ||
    fromFile.NODE_ENV === "production"
  )
    throw Error("Seed de testes bloqueado em NODE_ENV=production.");
  // Deliberadamente ignora DATABASE_URL do processo e o .env normal.
  const url = environment.TEST_DATABASE_URL || fromFile.TEST_DATABASE_URL;
  if (!url)
    throw Error(
      "Configure TEST_DATABASE_URL em backend/.env.test ou no ambiente. O .env normal não será usado.",
    );
  const parsed = new URL(url);
  if (!["postgresql:", "postgres:"].includes(parsed.protocol))
    throw Error("TEST_DATABASE_URL deve apontar para PostgreSQL.");
  const database = decodeURIComponent(parsed.pathname.slice(1));
  if (!database) throw Error("Informe o banco em TEST_DATABASE_URL.");
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
  if (
    !local &&
    !/test|teste|dev|sandbox|homolog|staging|faker/i.test(database) &&
    !options.allowRemote
  )
    throw Error(
      "Banco remoto sem nome de testes. Para homologação remota já conferida, use --allow-remote-test-database.",
    );
  const password =
    environment.SEED_TEST_PASSWORD ||
    fromFile.SEED_TEST_PASSWORD ||
    DEFAULT_PASSWORD;
  if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72)
    throw Error(
      "SEED_TEST_PASSWORD deve ter pelo menos 8 caracteres e até 72 bytes.",
    );
  // A porta local do túnel pode aceitar TCP mesmo com o destino remoto indisponível.
  for (const [name, seconds] of Object.entries({
    connect_timeout: 5,
    pool_timeout: 10,
    socket_timeout: 15,
  })) {
    const configured = Number(parsed.searchParams.get(name));
    if (!(configured > 0 && configured <= seconds))
      parsed.searchParams.set(name, String(seconds));
  }
  parsed.searchParams.set("application_name", "stoneflow-seed");
  return {
    url: parsed.toString(),
    password,
    target: `${parsed.hostname}:${parsed.port || 5432}/${database}`,
    customPassword: password !== DEFAULT_PASSWORD,
  };
}
async function selectSeedTenant(tx, plan, options) {
  if (options.tenantId !== undefined) {
    const id = options.tenantId;
    if (!Number.isInteger(id) || id < 1 || id > 2147483647)
      throw Error("ID da empresa inválido.");
    let tenant;
    try {
      [tenant] = await tx.$queryRaw`SELECT id, name FROM tenants WHERE id = ${id} FOR UPDATE NOWAIT`;
    } catch (error) {
      if (error.meta?.code === "55P03")
        throw Error(`Empresa ${id} ocupada por outra operação. Tente novamente em alguns instantes.`);
      throw error;
    }
    if (!tenant) throw Error(`Empresa ${id} não encontrada no banco de testes.`);
    const email = plan.users.find(user => user.role === "TENANT_ADMIN").email;
    const existing = await tx.user.findUnique({
      where: { tenantId_email: { tenantId: id, email } },
      select: { id: true },
    });
    if (existing)
      throw Error(`O lote ${options.runId} já existe na empresa ${id}. Use outro --run-id.`);
    return tenant;
  }
  if (await tx.tenant.findUnique({ where: { name: plan.tenant.name }, select: { id: true } }))
    throw Error(`A empresa ${plan.tenant.name} já existe. Use outro --run-id. Nenhum dado existente foi apagado.`);
  return tx.tenant.create({
    data: {
      ...plan.tenant,
      status: "ACTIVE",
      isActive: true,
      timezone: "America/Sao_Paulo",
      language: "pt-BR",
      plan: "TEST",
      createdAt: new Date(options.referenceDate.getTime() - 120 * DAY),
      trialEndsAt: new Date(Date.now() + 365 * DAY),
      currentPeriodEnd: new Date(Date.now() + 365 * DAY),
    },
  });
}

async function populate(prisma, plan, options, password) {
  const report = options.onProgress || (() => {});
  const bcrypt = require("bcrypt");
  const stockFactory = require("./src/modules/inventory/service").createService;
  const orderFactory =
    require("./src/modules/orderServices/service").createService;
  const financeFactory =
    require("./src/modules/finances/service").createService;
  const hash = await bcrypt.hash(password, 12);
  report("Abrindo transação e conferindo a empresa...");
  return prisma.$transaction(
    async (tx) => {
      const tenant = await selectSeedTenant(tx, plan, options);
      report(`Empresa #${tenant.id} selecionada. Criando usuários, locais e estoque...`);
      const batch = options.tenantId ? ` [Faker ${options.runId}]` : "";
      // Os serviços compartilham a transação externa; não abrem transações aninhadas.
      const scoped = new Proxy(tx, {
        get(target, key) {
          if (key === "$transaction") return (fn) => fn(tx);
          const value = Reflect.get(target, key);
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
      const stock = stockFactory(scoped),
        orders = orderFactory(scoped),
        finance = financeFactory(scoped);
      const users = [];
      for (const user of plan.users)
        users.push(
          await tx.user.create({
            data: {
              ...user,
              password: hash,
              tenantId: tenant.id,
              createdAt: new Date(options.referenceDate.getTime() - 120 * DAY),
            },
          }),
        );
      const admin = users.find((u) => u.role === "TENANT_ADMIN"),
        technicians = users.filter((u) => u.role === "TECHNICIAN"),
        seller = users.find((u) => u.role === "SALES");
      const locations = [];
      for (const nome of [
        "Balcão de testes",
        "Oficina de testes",
        "Depósito de testes",
      ])
        locations.push(
          await tx.localizacao.create({
            data: { tenantId: tenant.id, nome: nome + batch, tipo: "INTERNO" },
          }),
        );
      const items = [];
      for (const row of plan.items) {
        const { locationIndex, ...data } = row;
        const item = await tx.itemEstoque.create({
          data: {
            ...data,
            tenantId: tenant.id,
            ativo: true,
            localizacaoId: locations[locationIndex].id,
          },
        });
        const opening = await stock.ledger(
          tx,
          admin,
          item,
          "ENTRADA",
          item.quantidade,
          null,
          "Saldo inicial fictício — Faker",
        );
        await tx.movimentacaoEstoque.update({
          where: { id: opening.id },
          data: {
            dataHora: new Date(options.referenceDate.getTime() - 90 * DAY),
          },
        });
        items.push(item);
      }
      const catalog = [];
      report("Criando serviços, clientes e aparelhos...");
      for (const row of plan.services)
        catalog.push(
          await tx.service.create({
            data: {
              ...row,
              tenantId: tenant.id,
              createdAt: new Date(options.referenceDate.getTime() - 100 * DAY),
            },
          }),
        );
      const clients = [];
      for (const row of plan.clients) {
        const { address, contact, ...data } = row;
        clients.push(
          await tx.client.create({
            data: {
              ...data,
              tenantId: tenant.id,
              createdAt: new Date(options.referenceDate.getTime() - 90 * DAY),
              addresses: { create: address },
              contacts: { create: contact },
            },
          }),
        );
      }
      const equipments = [];
      for (const row of plan.equipments) {
        const { clientIndex, ...data } = row;
        equipments.push(
          await tx.equipment.create({
            data: {
              ...data,
              tenantId: tenant.id,
              dataEntrada: new Date(options.referenceDate.getTime() - 80 * DAY),
              clientId: clients[clientIndex].id,
            },
          }),
        );
      }
      const type = await tx.orderType.create({
        data: {
          tenantId: tenant.id,
          name: "Manutenção — TESTES FAKER" + batch,
          description: "Checklist de testes",
          checklistTemplate: [
            {
              id: 1,
              label: "Inspeção realizada",
              tipo: "boolean",
              required: true,
            },
          ],
        },
      });
      let invoiceCount = 0,
        paymentCount = 0;
      if (plan.orders.length) report(`Processando ${plan.orders.length} ordens de serviço...`);
      for (let i = 0; i < plan.orders.length; i++) {
        const row = plan.orders[i],
          service = catalog[row.serviceIndex],
          technician = technicians[i % technicians.length];
        const order = await orders.create(admin, {
          clientId: clients[row.clientIndex].id,
          equipmentId: equipments[row.equipmentIndex].id,
          equipmentIds: [equipments[row.equipmentIndex].id],
          assignedTo: technician.id,
          orderTypeId: type.id,
          description: row.description,
          billingValue: service.price,
          scheduledFor: new Date(row.createdAt.getTime() + DAY),
          slaDeadline: new Date(
            options.referenceDate.getTime() + (i % 3 === 0 ? -2 : 3) * DAY,
          ),
          checklist: { checklist_1: true },
          services: [{ serviceId: service.id, quantidade: 1 }],
          reserveItems: [
            { itemId: items[row.itemIndex].id, quantidade: row.quantity },
          ],
        });
        if (row.expense && row.scenario !== "CANCELED")
          await tx.expense.create({
            data: {
              orderServiceId: order.id,
              description: "Despesa fictícia aprovada",
              amount: row.expense,
              date: row.createdAt,
              createdAt: row.createdAt,
              registeredBy: admin.id,
              approved: true,
              approvedBy: admin.id,
              approvedAt: row.createdAt,
              category: "Material de teste",
            },
          });
        if (row.scenario === "IN_PROGRESS")
          await orders.update(admin, order.id, { status: "IN_PROGRESS" });
        else if (row.scenario === "PENDING")
          await orders.update(admin, order.id, {
            status: "PENDING",
            pendingReason: "Aguardando peça — cenário de teste",
          });
        else if (row.scenario === "CANCELED") {
          await stock.changeReservation(
            admin,
            order.reserveItems[0].id,
            "EFFECTIVE",
          );
          await orders.update(admin, order.id, {
            status: "CANCELED",
            cancelReason: "Cliente desistiu — cenário de teste",
          });
        } else if (row.scenario !== "OPEN") {
          await orders.update(admin, order.id, { status: "IN_PROGRESS" });
          await orders.update(admin, order.id, {
            status: "FINISHED",
            report: "Serviço concluído e testado — dados fictícios",
            checklistResponses: { checklist_1: true },
          });
          const overdue = ["PARTIAL_OVERDUE", "OVERDUE"].includes(row.scenario);
          const invoice = await finance.create(
            tenant.id,
            {
              orderServiceId: order.id,
              status: row.scenario === "DRAFT" ? "rascunho" : "emitida",
              paymentMethod: "PIX",
              dueDate: new Date(
                options.referenceDate.getTime() + (overdue ? -5 : 14) * DAY,
              ),
            },
            { fromOrder: true },
          );
          invoiceCount++;
          await tx.invoice.update({
            where: { id: invoice.id },
            data: { createdAt: new Date(row.createdAt.getTime() + 3 * DAY) },
          });
          if (["PAID", "PARTIAL_OVERDUE"].includes(row.scenario)) {
            await finance.pay(tenant.id, invoice.id, {
              amountPaid:
                row.scenario === "PAID"
                  ? invoice.total
                  : money(Math.round(invoice.total * 50)),
              paymentMethod: i % 2 ? "DINHEIRO" : "PIX",
              paidAt: new Date(options.referenceDate.getTime() - DAY),
              notes: "Recebimento manual fictício — não é confirmação bancária",
            });
            paymentCount++;
          }
          if (row.scenario === "CANCELED_INVOICE")
            await finance.transition(tenant.id, invoice.id, "cancelada");
        }
        const final = await tx.orderService.findUnique({
          where: { id: order.id },
          select: { status: true },
        });
        const history = await tx.statusHistory.findMany({
          where: { orderServiceId: order.id },
          orderBy: { id: "asc" },
        });
        const eventDate = new Date(
          row.createdAt.getTime() + (history.length - 1) * DAY,
        );
        await tx.orderService.update({
          where: { id: order.id },
          data: {
            createdAt: row.createdAt,
            ...(final.status === "IN_PROGRESS" || final.status === "FINISHED"
              ? { startedAt: new Date(row.createdAt.getTime() + DAY) }
              : {}),
            ...(["FINISHED", "CANCELED"].includes(final.status)
              ? { closedAt: eventDate }
              : {}),
          },
        });
        for (let n = 0; n < history.length; n++)
          await tx.statusHistory.update({
            where: { id: history[n].id },
            data: { changedAt: new Date(row.createdAt.getTime() + n * DAY) },
          });
        const movements = await tx.movimentacaoEstoque.findMany({
          where: { osId: order.id },
          orderBy: { id: "asc" },
        });
        for (let n = 0; n < movements.length; n++)
          await tx.movimentacaoEstoque.update({
            where: { id: movements[n].id },
            data: {
              dataHora: new Date(
                eventDate.getTime() - (movements.length - 1 - n) * 1000,
              ),
            },
          });
        await tx.reservaEstoque.updateMany({
          where: { osId: order.id, status: "PENDING" },
          data: { criadoEm: row.createdAt, atualizadoEm: row.createdAt },
        });
        await tx.reservaEstoque.updateMany({
          where: { osId: order.id, status: { in: ["EFFECTIVE", "CANCELLED"] } },
          data: { criadoEm: row.createdAt, atualizadoEm: eventDate },
        });
        await tx.orderPart.updateMany({
          where: { orderId: order.id },
          data: { createdAt: eventDate },
        });
        if ((i + 1) % 5 === 0 || i + 1 === plan.orders.length)
          report(`Ordens processadas: ${i + 1}/${plan.orders.length}.`);
      }
      if (plan.leads.length) report("Criando leads, oportunidades e tarefas...");
      for (let i = 0; i < plan.leads.length; i++) {
        const row = plan.leads[i],
          client = clients[row.clientIndex];
        const lead = await tx.lead.create({
          data: {
            tenantId: tenant.id,
            clientId: client.id,
            assignedTo: seller.id,
            status: row.status,
            createdAt: new Date(options.referenceDate.getTime() - 20 * DAY),
            email: client.email,
            phone: client.phone,
            company: client.name,
            origem: "OUTROS",
          },
        });
        const closed = ["WON", "LOST"].includes(row.status);
        await tx.opportunity.create({
          data: {
            tenantId: tenant.id,
            leadId: lead.id,
            vendorId: seller.id,
            createdAt: new Date(options.referenceDate.getTime() - 18 * DAY),
            title: row.title,
            description: row.notes,
            value: row.value,
            probability:
              row.status === "WON" ? 100 : row.status === "LOST" ? 0 : 50,
            stage:
              row.status === "WON"
                ? "GANHA"
                : row.status === "LOST"
                  ? "PERDIDA"
                  : ["PROSPECCAO", "QUALIFICACAO", "NEGOCIACAO", "PROPOSTA"][
                      i % 4
                    ],
            expectedCloseDate: new Date(
              options.referenceDate.getTime() + (closed ? -1 : 15) * DAY,
            ),
            closedAt: closed
              ? new Date(options.referenceDate.getTime() - DAY)
              : null,
          },
        });
        await tx.task.create({
          data: {
            tenantId: tenant.id,
            vendorId: seller.id,
            leadId: lead.id,
            createdAt: new Date(options.referenceDate.getTime() - 17 * DAY),
            type: "FOLLOW_UP",
            priority: i % 3 === 0 ? "ALTA" : "MEDIA",
            title: `Retornar contato de teste ${i + 1}`,
            description: row.notes,
            status: closed ? "DONE" : "TODO",
            completedAt: closed
              ? new Date(options.referenceDate.getTime() - DAY)
              : null,
          },
        });
      }
      report("Gravações concluídas. Confirmando a transação...");
      return {
        tenantId: tenant.id,
        tenantName: tenant.name,
        adminEmail: admin.email,
        technicianEmail: technicians[0].email,
        sellerEmail: seller.email,
        clients: clients.length,
        users: users.length,
        equipments: equipments.length,
        items: items.length,
        orders: plan.orders.length,
        invoices: invoiceCount,
        payments: paymentCount,
        leads: plan.leads.length,
        opportunities: plan.leads.length,
        tasks: plan.leads.length,
      };
    },
    { timeout: 300000, maxWait: 10000 },
  );
}
async function main(argv = process.argv.slice(2)) {
  const options = optionsFrom(argv);
  if (options.help) {
    console.log(
      "Uso: npm run seed:test -- [--apply] [--tenant-id 2] [--run-id demo] [--seed 42] [--date YYYY-MM-DD]\n--tenant-id seleciona uma empresa existente; se omitido, cria uma empresa fictícia.\nQuantidades: --clients 150 --users 12 --equipments 240 --items 120 --orders 120 --leads 40\nSem --apply: somente prévia, sem conectar ao banco.\nConexão: TEST_DATABASE_URL em .env.test; --env-file caminho altera esse arquivo.\nBancos remotos genéricos exigem --allow-remote-test-database. Nenhum dado existente é excluído.",
    );
    return;
  }
  const plan = buildPlan(options);
  console.log("DADOS FICTÍCIOS — Faker pt_BR");
  console.table({
    empresa: options.tenantId ? `Empresa existente #${options.tenantId}` : plan.tenant.name,
    clientes: plan.clients.length,
    usuarios: plan.users.length,
    aparelhos: plan.equipments.length,
    itens: plan.items.length,
    locais: 3,
    servicos: plan.services.length,
    ordens: plan.orders.length,
    leads: plan.leads.length,
    oportunidades: plan.leads.length,
    tarefas: plan.leads.length,
  });
  if (!options.apply) {
    console.log(
      "Prévia concluída. Nenhuma conexão ou gravação. Configure .env.test e acrescente --apply para popular.",
    );
    return;
  }
  const config = readTestEnvironment(options);
  console.log("Destino de testes:", config.target);
  const { PrismaClient } = require("@prisma/client");
  const prisma = new PrismaClient({ datasources: { db: { url: config.url } } });
  try {
    console.log("Testando a conexão com PostgreSQL...");
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      const message = `PostgreSQL não respondeu em ${config.target}. Confira a conexão, as credenciais e, se usar SSH, o túnel.`;
      throw Object.assign(new Error(message), { code: error.code });
    }
    const started = Date.now();
    const onProgress = message => console.log(`[${Math.round((Date.now() - started) / 1000)}s] ${message}`);
    const result = await populate(prisma, plan, { ...options, onProgress }, config.password);
    console.log("Dados criados em uma transação:");
    console.table(result);
    console.log(
      config.customPassword
        ? "Senha: definida em SEED_TEST_PASSWORD (não exibida)."
        : `Senha dos usuários de teste: ${DEFAULT_PASSWORD}`,
    );
    console.log(
      "Use o ID da empresa acima se o login solicitar. O backend deve apontar para o mesmo banco de testes.",
    );
  } finally {
    await prisma.$disconnect();
  }
}
if (require.main === module)
  main().catch((error) => {
    console.error(
      "Seed não concluído. Nenhum lote parcial foi mantido.",
      error.code || "",
      String(error.message).replace(
        /postgres(?:ql)?:\/\/[^\s'\"]+/gi,
        "[conexão omitida]",
      ),
    );
    process.exitCode = 1;
  });
module.exports = {
  optionsFrom,
  buildPlan,
  readTestEnvironment,
  populate,
  cpf,
  cnpj,
  imei,
};
