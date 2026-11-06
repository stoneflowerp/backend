const { test } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { createProfileService } = require("../src/modules/auth/profileService");
const { createDashboardService } = require("../src/modules/dashboard/service");
const { signSession, validSession } = require("../src/modules/auth/session");
const {
  createCredentialsService,
} = require("../src/modules/auth/credentialsService");
const actor = { id: 1, tenantId: 1, role: "USER" };
async function profileFixture() {
  let users = [
    {
      id: 1,
      tenantId: 1,
      role: "USER",
      name: "Pessoa",
      email: "pessoa@example.com",
      password: await bcrypt.hash("senha-atual", 4),
    },
    {
      id: 2,
      tenantId: 1,
      role: "ADMIN",
      name: "Outro",
      email: "OUTRO@example.com",
      password: "hash",
    },
  ];
  const find = (where) =>
    users.find(
      (u) =>
        u.id === (where.id ?? u.id) &&
        u.tenantId === where.tenantId &&
        (!where.NOT || u.id !== where.NOT.id) &&
        (!where.email ||
          u.email.toLowerCase() === where.email.equals.toLowerCase()),
    );
  let writes = 0;
  const db = {
    user: {
      findFirst: async ({ where, select }) => {
        const u = find(where);
        return u && select
          ? Object.fromEntries(Object.keys(select).map((k) => [k, u[k]]))
          : u || null;
      },
      update: async ({ where, data }) => {
        writes++;
        const u = users.find((u) => u.id === where.id);
        Object.assign(u, data);
        return u;
      },
    },
    $queryRaw: async () => [{ id: 1 }],
    $transaction: async (fn) => {
      const before = structuredClone(users);
      try {
        return await fn(db);
      } catch (e) {
        users = before;
        throw e;
      }
    },
  };
  return {
    service: createProfileService(db),
    users: () => users,
    writes: () => writes,
  };
}
test("self profile exposes only public fields and updates name without changing permissions", async () => {
  const f = await profileFixture(),
    profile = await f.service.get(actor);
  assert.deepEqual(Object.keys(profile).sort(), [
    "email",
    "id",
    "name",
    "role",
    "tenantId",
  ]);
  const result = await f.service.update(actor, { name: " Nome atualizado " });
  assert.equal(result.user.name, "Nome atualizado");
  assert.equal(result.user.role, "USER");
  assert.equal(result.user.tenantId, 1);
  assert.equal("password" in result.user, false);
  await assert.rejects(f.service.get({ ...actor, tenantId: 2 }), {
    status: 404,
  });
});
test("profile rejects privilege escalation and selecting another account before writing", async () => {
  const f = await profileFixture();
  for (const field of [
    "role",
    "tenantId",
    "id",
    "status",
    "commissionPercent",
    "password",
    "tenant",
  ])
    await assert.rejects(
      f.service.update(actor, { [field]: field === "role" ? "ADMIN" : 2 }),
      { status: 400 },
    );
  assert.equal(f.writes(), 0);
  assert.equal(f.users()[1].role, "ADMIN");
});
test("changing email requires the current password, normalizes and detects tenant-local case-insensitive collision", async () => {
  const f = await profileFixture();
  await assert.rejects(f.service.update(actor, { email: "novo@example.com" }));
  await assert.rejects(
    f.service.update(actor, {
      email: "novo@example.com",
      currentPassword: "errada",
    }),
  );
  await assert.rejects(
    f.service.update(actor, {
      email: "Outro@example.com",
      currentPassword: "senha-atual",
    }),
    { status: 409 },
  );
  const result = await f.service.update(actor, {
    email: " Novo@Example.com ",
    currentPassword: "senha-atual",
  });
  assert.equal(result.user.email, "novo@example.com");
  assert.equal(result.passwordChanged, false);
});
test("new password is validated and stored only as a bcrypt hash", async () => {
  const f = await profileFixture();
  for (const password of ["curta", "á".repeat(40)])
    await assert.rejects(
      f.service.update(actor, {
        currentPassword: "senha-atual",
        newPassword: password,
        confirmPassword: password,
      }),
    );
  await assert.rejects(
    f.service.update(actor, {
      currentPassword: "senha-atual",
      newPassword: "nova-senha-segura",
      confirmPassword: "outra",
    }),
  );
  const result = await f.service.update(actor, {
    currentPassword: "senha-atual",
    newPassword: "nova-senha-segura",
    confirmPassword: "nova-senha-segura",
  });
  assert.equal(result.passwordChanged, true);
  assert.notEqual(f.users()[0].password, "nova-senha-segura");
  assert.equal(
    await bcrypt.compare("nova-senha-segura", f.users()[0].password),
    true,
  );
  assert.equal(
    await bcrypt.compare("senha-atual", f.users()[0].password),
    false,
  );
  assert.equal("password" in result.user, false);
});
test("session tokens reject legacy sessions and are invalidated by changing the password hash", () => {
  const previous = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only-session-secret";
  try {
    const user = { ...actor, password: "salted-bcrypt-hash" },
      token = signSession(user, {
        name: "Empresa",
        companyName: "Empresa",
        companyDocument: "x",
      }),
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    assert.equal(validSession(decoded, user), true);
    assert.equal(validSession({}, user), false);
    assert.equal(
      validSession(decoded, { ...user, password: "different-bcrypt-hash" }),
      false,
    );
    assert.equal(decoded.password, undefined);
  } finally {
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
  }
});
function dashboardFixture() {
  const calls = [];
  const db = {
    orderService: {
      groupBy: async (args) => {
        calls.push(["group", args]);
        return [
          { status: "OPEN", _count: { id: 3 } },
          { status: "PENDING", _count: { id: 2 } },
        ];
      },
      count: async (args) => {
        calls.push(["count", args]);
        return 1;
      },
      findMany: async (args) => {
        calls.push(["attention", args]);
        return [];
      },
    },
    $queryRaw: async (query) => {
      calls.push(["sql", query]);
      return query.text.includes("FROM entries")
        ? [{ outstanding: 150, overdue: 50 }]
        : [{ total: 4n }];
    },
  };
  return { service: createDashboardService(db), calls };
}
test("dashboard counts in the database and bounds the attention list; money is administrator-only", async () => {
  const f = dashboardFixture(),
    result = await f.service.get(
      { ...actor, role: "ADMIN" },
      new Date("2026-11-06T12:00:00Z"),
    );
  assert.deepEqual(result.orders, {
    open: 3,
    inProgress: 0,
    pending: 2,
    overdue: 1,
  });
  assert.equal(result.lowStock, 4);
  assert.deepEqual(result.finance, { outstanding: 150, overdue: 50 });
  assert.equal(result.canCreateOrder, true);
  const list = f.calls.find((c) => c[0] === "attention")[1];
  assert.equal(list.take, 8);
  assert.equal(list.where.tenantId, 1);
  assert.deepEqual(list.where.status.in, ["OPEN", "IN_PROGRESS", "PENDING"]);
  assert.equal(list.select.client.select.name, true);
  const basic = dashboardFixture(),
    safe = await basic.service.get(actor);
  assert.equal(safe.finance, null);
  assert.equal(basic.calls.filter((c) => c[0] === "sql").length, 1);
});
test("technician dashboard is scoped to assigned orders, including overdue counts and links", async () => {
  const f = dashboardFixture(),
    result = await f.service.get({ ...actor, role: "TECHNICIAN" });
  assert.equal(result.scope, "assigned");
  assert.equal(result.assignedTo, 1);
  assert.equal(result.canCreateOrder, false);
  assert.equal(result.finance, null);
  for (const [kind, args] of f.calls.filter((c) => c[0] !== "sql")) {
    assert.equal(args.where.assignedTo, 1, kind);
    assert.equal(args.where.tenantId, 1, kind);
  }
});
test("updated profile credentials can sign in; old credentials fail, including case-insensitive email lookup", async () => {
  const f = await profileFixture();
  const tenant = { id: 1, isActive: true };
  const credentials = createCredentialsService({
    user: {
      findMany: async ({ where }) =>
        f
          .users()
          .filter(
            (u) =>
              u.email.toLowerCase() === where.email.equals &&
              (!where.tenantId || u.tenantId === where.tenantId),
          )
          .map((u) => ({ ...u, status: "Ativo", tenant })),
    },
  });
  await f.service.update(actor, {
    email: "novo@example.com",
    currentPassword: "senha-atual",
    newPassword: "nova-senha-segura",
    confirmPassword: "nova-senha-segura",
  });
  const found = await credentials.authenticate({
    email: "NOVO@EXAMPLE.COM",
    password: "nova-senha-segura",
  });
  assert.equal(found.id, 1);
  assert.equal(found.tenantId, 1);
  await assert.rejects(
    credentials.authenticate({
      email: "pessoa@example.com",
      password: "senha-atual",
    }),
    { status: 401 },
  );
  await assert.rejects(
    credentials.authenticate({
      email: "novo@example.com",
      password: "senha-atual",
    }),
    { status: 401 },
  );
});
test("ambiguous multi-company login requires a company and cannot choose one arbitrarily", async () => {
  const hash = await bcrypt.hash("senha-login", 4),
    rows = [
      { id: 1, tenantId: 1, password: hash, status: "Ativo" },
      { id: 2, tenantId: 2, password: hash, status: "Ativo" },
    ];
  const credentials = createCredentialsService({
    user: {
      findMany: async ({ where }) =>
        rows.filter((u) => !where.tenantId || where.tenantId === u.tenantId),
    },
  });
  await assert.rejects(
    credentials.authenticate({
      email: "login@example.com",
      password: "senha-login",
    }),
    { status: 409 },
  );
  assert.equal(
    (
      await credentials.authenticate({
        email: "login@example.com",
        password: "senha-login",
        tenantId: 2,
      })
    ).id,
    2,
  );
  rows[1].status = "Inativo";
  await assert.rejects(
    credentials.authenticate({
      email: "login@example.com",
      password: "senha-login",
      tenantId: 2,
    }),
    { status: 403 },
  );
});
