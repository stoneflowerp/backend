const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const {
  optionsFrom,
  buildPlan,
  readTestEnvironment,
  populate,
} = require("../seedTestData");
const settings = (args = []) => optionsFrom(["--date", "2026-01-01", ...args]);
test("Faker plan is reproducible and covers every operational and financial scenario", () => {
  const options = settings(),
    a = buildPlan(options),
    b = buildPlan(options);
  assert.deepEqual(a, b);
  assert.equal(a.clients.length, 150);
  assert.equal(a.users.length, 12);
  assert.equal(a.equipments.length, 240);
  assert.equal(a.items.length, 120);
  assert.equal(a.orders.length, 120);
  assert.equal(new Set(a.orders.map((o) => o.scenario)).size, 10);
  assert.deepEqual(
    new Set(a.users.map((u) => u.role)),
    new Set(["ADMIN", "TENANT_ADMIN", "TECHNICIAN", "SALES", "USER"]),
  );
  assert.notEqual(
    a.tenant.companyDocument,
    buildPlan(settings(["--run-id", "outra-empresa"])).tenant.companyDocument,
  );
});
test("generated relationships, identities and stock are consistent without real contact addresses", () => {
  const plan = buildPlan(settings());
  assert.equal(
    new Set(plan.clients.map((c) => c.documento)).size,
    plan.clients.length,
  );
  assert.equal(
    new Set(plan.equipments.map((e) => e.imei)).size,
    plan.equipments.length,
  );
  assert.ok(plan.users.every((u) => u.email.endsWith("@example.test")));
  assert.ok(plan.clients.every((c) => c.email.endsWith("@example.test")));
  for (const equipment of plan.equipments) {
    assert.ok(plan.clients[equipment.clientIndex]);
    assert.match(equipment.imei, /^\d{15}$/);
  }
  const demand = Array(plan.items.length).fill(0);
  for (const order of plan.orders) {
    assert.equal(
      plan.equipments[order.equipmentIndex].clientIndex,
      order.clientIndex,
    );
    assert.ok(plan.services[order.serviceIndex]);
    assert.ok(plan.items[order.itemIndex]);
    if (order.scenario !== "CANCELED")
      demand[order.itemIndex] += order.quantity;
  }
  for (let i = 0; i < plan.items.length; i++) {
    const available = plan.items[i].quantidade - demand[i];
    assert.ok(available >= 3);
    if (i % 4 === 0) assert.ok(available <= plan.items[i].estoqueMinimo);
  }
});
test("CLI rejects invalid sizes, identifiers, conflicting write flags and future dates", () => {
  for (const args of [
    ["--users", "4"],
    ["--clients", "0"],
    ["--items", "1.5"],
    ["--run-id", "../real"],
    ["--apply", "--dry-run"],
    ["--date", "2999-01-01"],
    ["--date", "2026-02-30"],
  ])
    assert.throws(() => optionsFrom(args));
  assert.equal(settings(["--orders", "0", "--leads", "0"]).orders, 0);
});
test("seed ignores production DATABASE_URL and refuses unsafe write environments", () => {
  const options = { ...settings(), envFile: ".missing-seed-test-environment" };
  assert.throws(
    () =>
      readTestEnvironment(options, {
        DATABASE_URL: "postgresql://real:secret@prod.invalid/production",
      }),
    /TEST_DATABASE_URL/,
  );
  assert.throws(
    () =>
      readTestEnvironment(options, {
        NODE_ENV: "production",
        TEST_DATABASE_URL: "postgresql://test:fake@localhost/stoneflow_test",
      }),
    /production/,
  );
  assert.throws(
    () =>
      readTestEnvironment(options, {
        TEST_DATABASE_URL: "postgresql://test:fake@remote.invalid/postgres",
      }),
    /remoto/,
  );
  const config = readTestEnvironment(options, {
    TEST_DATABASE_URL: "postgresql://test:fake@localhost/stoneflow_test",
  });
  assert.equal(config.target, "localhost:5432/stoneflow_test");
  assert.equal(config.target.includes("fake"), false);
  const remote = readTestEnvironment(
    { ...options, allowRemote: true },
    { TEST_DATABASE_URL: "postgresql://test:fake@remote.invalid/postgres" },
  );
  assert.equal(remote.target, "remote.invalid:5432/postgres");
});
test("default command is an offline preview even with an ambient production database URL", () => {
  const output = execFileSync(
    process.execPath,
    [
      path.resolve(__dirname, "../seedTestData.js"),
      "--clients",
      "3",
      "--equipments",
      "4",
      "--items",
      "2",
      "--orders",
      "2",
      "--leads",
      "0",
    ],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        TEST_DATABASE_URL: "",
        DATABASE_URL: "postgresql://invalid:invalid@127.0.0.1:1/production",
      },
      timeout: 10000,
      windowsHide: true,
    },
  );
  assert.match(output, /Nenhuma conexão ou gravação/);
  assert.match(output, /faker-demo/);
});
test("existing test tenant is never reset or overwritten", async () => {
  let createCalled = false;
  const db = {
    $transaction: async (fn) =>
      fn({
        tenant: {
          findUnique: async () => ({ id: 1 }),
          create: async () => {
            createCalled = true;
          },
        },
      }),
  };
  const options = settings([
    "--clients",
    "2",
    "--equipments",
    "2",
    "--items",
    "2",
    "--orders",
    "0",
    "--leads",
    "0",
  ]);
  await assert.rejects(
    populate(db, buildPlan(options), options, "SenhaTeste@123"),
    /já existe/,
  );
  assert.equal(createCalled, false);
});
test("all explicit seed write fields exist in the generated Prisma schema", () => {
  const fs = require("node:fs"),
    ts = require("typescript"),
    { Prisma } = require("@prisma/client");
  const models = new Map(
    Prisma.dmmf.datamodel.models.map((m) => [
      m.name[0].toLowerCase() + m.name.slice(1),
      m,
    ]),
  );
  const source = fs.readFileSync(
    path.resolve(__dirname, "../seedTestData.js"),
    "utf8",
  );
  const ast = ts.createSourceFile(
    "seedTestData.js",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  );
  let checked = 0;
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ["create", "update", "updateMany"].includes(node.expression.name.text)
    ) {
      const delegate = node.expression.expression;
      if (
        ts.isPropertyAccessExpression(delegate) &&
        models.has(delegate.name.text)
      ) {
        const argument = node.arguments[0];
        const data =
          argument &&
          ts.isObjectLiteralExpression(argument) &&
          argument.properties.find(
            (p) => ts.isPropertyAssignment(p) && p.name.getText(ast) === "data",
          );
        if (data && ts.isObjectLiteralExpression(data.initializer)) {
          const model = models.get(delegate.name.text),
            fields = new Set(model.fields.map((f) => f.name));
          for (const field of data.initializer.properties)
            if (
              ts.isPropertyAssignment(field) ||
              ts.isShorthandPropertyAssignment(field)
            )
              assert.ok(
                fields.has(field.name.getText(ast)),
                `${model.name}.${field.name.getText(ast)} does not exist`,
              );
          checked++;
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.ok(checked >= 15, "Seed writes must actually be checked");
});
test("seed executes master-data creation against schema-validating delegates and uses Equipment.dataEntrada", async () => {
  const { Prisma } = require("@prisma/client");
  const models = new Map(Prisma.dmmf.datamodel.models.map((m) => [m.name, m]));
  const writes = [];
  function validate(model, data) {
    for (const [key, value] of Object.entries(data)) {
      const field = models.get(model).fields.find((f) => f.name === key);
      assert.ok(field, `Unknown ${model}.${key}`);
      if (field.kind === "object" && value?.create)
        for (const child of Array.isArray(value.create)
          ? value.create
          : [value.create])
          validate(field.type, child);
    }
  }
  const tx = {};
  for (const model of models.values()) {
    let next = 1;
    const delegate = model.name[0].toLowerCase() + model.name.slice(1);
    tx[delegate] = {
      findUnique: async () => null,
      create: async ({ data }) => {
        validate(model.name, data);
        const record = { id: next++, ...data };
        writes.push({ model: model.name, data: record });
        return record;
      },
      update: async ({ where, data }) => {
        validate(model.name, data);
        return { ...where, ...data };
      },
    };
  }
  const options = settings([
    "--users",
    "5",
    "--clients",
    "3",
    "--equipments",
    "4",
    "--items",
    "2",
    "--orders",
    "0",
    "--leads",
    "2",
  ]);
  const result = await populate(
    { $transaction: async (fn) => fn(tx) },
    buildPlan(options),
    options,
    "SenhaTeste@123",
  );
  assert.equal(result.equipments, 4);
  assert.equal(result.clients, 3);
  assert.equal(result.leads, 2);
  const devices = writes.filter((w) => w.model === "Equipment");
  assert.ok(devices.every((w) => w.data.dataEntrada instanceof Date));
  assert.ok(devices.every((w) => !("createdAt" in w.data)));
});
