const { test } = require("node:test");
const assert = require("node:assert/strict");
const inventory = require("../src/modules/inventory/service");
const orders = require("../src/modules/orderServices/service");
const { pagination, list } = require("../src/utils/pagination");
const user = { id: 1, tenantId: 1, role: "ADMIN" };
function fixture() {
  let state = {
    items: [
      {
        id: 1,
        tenantId: 1,
        nome: "Peça",
        ativo: true,
        quantidade: 10,
        estoqueMinimo: 8,
        localizacaoId: 1,
      },
      { id: 2, tenantId: 2, nome: "Outro tenant", ativo: true, quantidade: 20 },
    ],
    orders: [
      {
        id: 1,
        tenantId: 1,
        clientId: 1,
        number: "OS-1",
        status: "OPEN",
        description: "Reparo",
        typeId: null,
        equipmentId: null,
        assignedTo: 1,
      },
    ],
    reservations: [],
    movements: [],
    parts: [],
    history: [],
    services: [],
    settings: [],
  };
  let queue = Promise.resolve();
  const match = (r, w = {}) =>
    Object.entries(w).every(([k, v]) =>
      k === "item"
        ? state.items.some(
            (i) => i.id === r.itemId && i.tenantId === v.tenantId,
          )
        : typeof v === "object" && v !== null
          ? v.in
            ? v.in.includes(r[k])
            : v.not
              ? r[k] !== v.not
              : true
          : r[k] === v,
    );
  const hydrate = (o) =>
    o
      ? {
          ...o,
          client: { id: 1, name: "Cliente" },
          equipmentList: [],
          reservaEstoques: state.reservations.filter((r) => r.osId === o.id),
          orderParts: state.parts.filter((p) => p.orderId === o.id),
          serviceItems: state.services.filter((s) => s.orderServiceId === o.id),
          expenses: [],
          statusHistory: state.history,
        }
      : null;
  const db = {
    $queryRaw: async () => [{ id: 1 }],
    itemEstoque: {
      findFirst: async ({ where }) =>
        state.items.find((i) => match(i, where)) || null,
      update: async ({ where, data }) => {
        const item = state.items.find((i) => i.id === where.id);
        if (data.quantidade)
          item.quantidade +=
            data.quantidade.increment ?? -(data.quantidade.decrement || 0);
        if (data.localizacaoId) item.localizacaoId = data.localizacaoId;
        return item;
      },
    },
    localizacao: {
      findFirst: async ({ where }) =>
        [1, 3].includes(where.id) && where.tenantId === 1
          ? { id: where.id }
          : null,
    },
    reservaEstoque: {
      aggregate: async ({ where }) => ({
        _sum: {
          quantidade: state.reservations
            .filter((r) => match(r, where))
            .reduce((s, r) => s + r.quantidade, 0),
        },
      }),
      findFirst: async ({ where }) =>
        state.reservations.find((r) => match(r, where)) || null,
      create: async ({ data }) => {
        const r = { id: state.reservations.length + 1, ...data };
        state.reservations.push(r);
        return r;
      },
      update: async ({ where, data }) => {
        const r = state.reservations.find((r) => r.id === where.id);
        Object.assign(r, data);
        return r;
      },
    },
    movimentacaoEstoque: {
      create: async ({ data }) => {
        const r = { id: state.movements.length + 1, ...data };
        state.movements.push(r);
        return r;
      },
    },
    orderPart: {
      create: async ({ data }) => {
        const r = { id: state.parts.length + 1, ...data };
        state.parts.push(r);
        return r;
      },
      findMany: async ({ where }) => state.parts.filter((p) => match(p, where)),
    },
    orderService: {
      findFirst: async ({ where }) =>
        hydrate(state.orders.find((o) => match(o, where))),
      create: async ({ data }) => {
        const { serviceItems, statusHistory, ...fields } = data;
        const order = {
          id: Math.max(...state.orders.map((o) => o.id)) + 1,
          ...fields,
        };
        state.orders.push(order);
        state.history.push(statusHistory.create);
        state.services.push(
          ...serviceItems.create.map((s) => ({
            ...s,
            orderServiceId: order.id,
          })),
        );
        return hydrate(order);
      },
      update: async ({ where, data }) => {
        const o = state.orders.find((o) => o.id === where.id);
        const { statusHistory, ...values } = data;
        Object.assign(o, values);
        if (statusHistory) state.history.push(statusHistory.create);
        return hydrate(o);
      },
    },
    client: {
      findFirst: async ({ where }) =>
        where.id === 1 && where.tenantId === 1 ? { id: 1 } : null,
    },
    user: {
      findFirst: async ({ where }) =>
        where.id === 1 && where.tenantId === 1 ? { id: 1 } : null,
    },
    equipment: { findFirst: async () => null },
    orderType: {
      findFirst: async () => ({
        checklistTemplate: [{ id: 1, required: true, tipo: "boolean" }],
      }),
    },
    invoice: { count: async () => 0 },
    orderInvoice: { count: async () => 0 },
    orderServiceItem: {
      deleteMany: async () => {},
      createMany: async () => {},
    },
    systemSetting: {
      findMany: async ({ where }) =>
        state.settings.filter((s) => s.tenantId === where.tenantId),
      upsert: async ({ where, create, update }) => {
        const found = state.settings.find(
          (s) =>
            s.tenantId === where.tenantId_key.tenantId &&
            s.key === where.tenantId_key.key,
        );
        if (found) {
          Object.assign(found, update);
          return found;
        }
        state.settings.push(create);
        return create;
      },
    },
    service: {
      findFirst: async ({ where }) =>
        where.id === 10 && where.tenantId === 1
          ? { id: 10, price: 20, active: true }
          : null,
    },
  };
  db.$transaction = (fn) => {
    const run = queue.then(async () => {
      const snapshot = structuredClone(state);
      try {
        return await fn(db);
      } catch (e) {
        state = snapshot;
        throw e;
      }
    });
    queue = run.catch(() => {});
    return run;
  };
  return {
    stock: inventory.createService(db),
    orders: orders.createService(db),
    db,
    state: () => state,
  };
}
test("inventory quantities and movement types are validated", () => {
  for (const value of [0, -1, 1.2, NaN, Infinity, "", null, true])
    assert.throws(() => inventory.quantity(value));
  assert.equal(inventory.quantity("3"), 3);
  assert.equal(inventory.movementType("Saída"), "SAIDA");
});
test("entry increases physical stock and output can cross minimum without going negative", async () => {
  const f = fixture();
  await f.stock.createMovement(user, {
    itemId: 1,
    tipo: "ENTRADA",
    quantidade: 2,
  });
  await f.stock.createMovement(user, {
    itemId: 1,
    tipo: "SAIDA",
    quantidade: 10,
  });
  assert.equal(f.state().items[0].quantidade, 2);
  assert.equal(f.state().movements.length, 2);
  await assert.rejects(
    f.stock.createMovement(user, { itemId: 1, tipo: "SAIDA", quantidade: 3 }),
    { status: 409 },
  );
});
test("pending reservation affects availability; effective is consumed only once", async () => {
  const f = fixture();
  const r = await f.stock.createReservation(user, {
    itemId: 1,
    osId: 1,
    quantidade: 4,
    usuarioId: 999,
  });
  assert.equal(f.state().items[0].quantidade, 10);
  assert.equal(await f.stock.available(f.db, f.state().items[0]), 6);
  await f.stock.changeReservation(user, r.id, "EFFECTIVE");
  await f.stock.changeReservation(user, r.id, "EFFECTIVE");
  assert.equal(f.state().items[0].quantidade, 6);
  assert.equal(await f.stock.available(f.db, f.state().items[0]), 6);
  assert.equal(f.state().movements.length, 1);
  assert.equal(f.state().movements[0].usuarioId, 1);
});
test("cancellation returns consumed stock once and cannot reactivate", async () => {
  const f = fixture(),
    r = await f.stock.createReservation(user, {
      itemId: 1,
      osId: 1,
      quantidade: 4,
      status: "EFFECTIVE",
    });
  await f.stock.changeReservation(user, r.id, "CANCELLED");
  await f.stock.changeReservation(user, r.id, "CANCELLED");
  assert.equal(f.state().items[0].quantidade, 10);
  assert.equal(f.state().movements.length, 2);
  assert.equal(
    f.state().parts.reduce((sum, p) => sum + p.quantidade, 0),
    0,
  );
  await assert.rejects(f.stock.changeReservation(user, r.id, "EFFECTIVE"), {
    status: 409,
  });
});
test("reservation protects stock against unreserved withdrawals", async () => {
  const f = fixture();
  await f.stock.createReservation(user, { itemId: 1, osId: 1, quantidade: 8 });
  await assert.rejects(
    f.stock.createMovement(user, { itemId: 1, tipo: "SAIDA", quantidade: 3 }),
    { status: 409 },
  );
  assert.equal(f.state().items[0].quantidade, 10);
});
test("concurrent reservations serialize and cannot overbook", async () => {
  const f = fixture(),
    results = await Promise.allSettled([
      f.stock.createReservation(user, { itemId: 1, quantidade: 7 }),
      f.stock.createReservation(user, { itemId: 1, quantidade: 7 }),
    ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(await f.stock.available(f.db, f.state().items[0]), 3);
});
test("cross-tenant item, OS and destination are rejected without side effects", async () => {
  const f = fixture();
  await assert.rejects(
    f.stock.createReservation(user, { itemId: 2, quantidade: 1 }),
    { status: 404 },
  );
  await assert.rejects(
    f.stock.createReservation(user, { itemId: 1, osId: 999, quantidade: 1 }),
    { status: 404 },
  );
  await assert.rejects(
    f.stock.createMovement(user, {
      itemId: 1,
      quantidade: 1,
      tipo: "ENTRADA",
      localDestinoId: 2,
    }),
    { status: 404 },
  );
  assert.equal(f.state().movements.length, 0);
  assert.equal(f.state().reservations.length, 0);
});
test("integral transfer changes location without changing stock; partial transfer rejected", async () => {
  const f = fixture();
  await assert.rejects(
    f.stock.createMovement(user, {
      itemId: 1,
      tipo: "TRANSFERENCIA",
      quantidade: 2,
      localOrigemId: 1,
      localDestinoId: 3,
    }),
  );
  await f.stock.createMovement(user, {
    itemId: 1,
    tipo: "TRANSFERENCIA",
    quantidade: 10,
    localOrigemId: 1,
    localDestinoId: 3,
  });
  assert.equal(f.state().items[0].quantidade, 10);
  assert.equal(f.state().items[0].localizacaoId, 3);
  assert.match(f.state().movements[0].observacao, /1 para 3/);
});
test("OS completion consumes pending reservations atomically and preserves closing metadata", async () => {
  const f = fixture();
  await f.stock.createReservation(user, { itemId: 1, osId: 1, quantidade: 4 });
  const finished = await f.orders.update(user, 1, {
    status: "FINISHED",
    report: "Equipamento reparado",
  });
  assert.equal(finished.status, "FINISHED");
  assert.ok(finished.closedAt);
  assert.equal(finished.closedBy, 1);
  assert.equal(f.state().items[0].quantidade, 6);
  assert.equal(f.state().movements.length, 1);
  await assert.rejects(
    f.orders.update(user, 1, { status: "FINISHED", report: "retry" }),
    { status: 409 },
  );
  assert.equal(f.state().movements.length, 1);
});
test("completion does not debit previously consumed pieces again", async () => {
  const f = fixture();
  await f.stock.createReservation(user, {
    itemId: 1,
    osId: 1,
    quantidade: 4,
    status: "EFFECTIVE",
  });
  await f.orders.update(user, 1, {
    status: "FINISHED",
    report: "Concluído",
    partsUsed: [{ itemId: 1, quantidade: 4 }],
  });
  assert.equal(f.state().items[0].quantidade, 6);
  assert.equal(f.state().movements.length, 1);
});
test("failed OS completion rolls back partial consumption, reservations, status and history", async () => {
  const f = fixture();
  await f.stock.createReservation(user, { itemId: 1, osId: 1, quantidade: 4 });
  await assert.rejects(
    f.orders.update(user, 1, {
      status: "FINISHED",
      report: "Conclusão",
      partsUsed: [{ itemId: 1, quantidade: 30 }],
    }),
  );
  assert.equal(f.state().items[0].quantidade, 10);
  assert.equal(f.state().reservations[0].status, "PENDING");
  assert.equal(f.state().orders[0].status, "OPEN");
  assert.equal(f.state().movements.length, 0);
  assert.equal(f.state().history.length, 0);
});
test("OS cancellation restores effective and unreserved consumption and frees pending reservations", async () => {
  const f = fixture();
  await f.stock.createReservation(user, {
    itemId: 1,
    osId: 1,
    quantidade: 3,
    status: "EFFECTIVE",
  });
  await f.stock.createReservation(user, { itemId: 1, osId: 1, quantidade: 2 });
  await f.stock.createMovement(user, {
    itemId: 1,
    osId: 1,
    tipo: "SAIDA",
    quantidade: 1,
  });
  await f.orders.update(user, 1, {
    status: "CANCELED",
    cancelReason: "Solicitação do cliente",
  });
  assert.equal(f.state().items[0].quantidade, 10);
  assert.ok(f.state().reservations.every((r) => r.status === "CANCELLED"));
  assert.equal(
    f.state().parts.reduce((s, p) => s + p.quantidade, 0),
    0,
  );
  assert.equal(f.state().orders[0].status, "CANCELED");
});
test("OS access, pending reason, required checklist and terminal transitions are enforced", async () => {
  const f = fixture();
  await assert.rejects(f.orders.get(2, 1), { status: 404 });
  await assert.rejects(
    f.orders.update({ ...user, id: 2, role: "TECHNICIAN" }, 1, {
      status: "IN_PROGRESS",
    }),
    { status: 403 },
  );
  await assert.rejects(f.orders.update(user, 1, { status: "PENDING" }));
  await f.orders.update({ ...user, role: "TECHNICIAN" }, 1, {
    description: "Relato do técnico",
    billingValue: null,
  });
  await assert.rejects(
    f.orders.update({ ...user, role: "TECHNICIAN" }, 1, { billingValue: 50 }),
    { status: 403 },
  );
  f.state().orders[0].typeId = 1;
  await assert.rejects(
    f.orders.update(user, 1, { status: "FINISHED", report: "OK" }),
  );
  await f.orders.update(user, 1, {
    status: "FINISHED",
    report: "OK",
    checklistResponses: { checklist_1: false },
  });
  assert.throws(() => orders.allowed("FINISHED", "OPEN"));
  assert.throws(() => orders.allowed("CANCELED", "IN_PROGRESS"));
});
test("pagination validates offset and limit and forwards both to the database", async () => {
  assert.deepEqual(pagination({ offset: "40", limit: "20" }), {
    limit: 20,
    offset: 40,
    page: 3,
  });
  for (const query of [
    { limit: "0" },
    { offset: "-1" },
    { limit: "101" },
    { offset: "NaN" },
    { page: "1.5" },
  ])
    assert.throws(() => pagination(query));
  let args, body;
  await list(
    {
      findMany: async (input) => {
        args = input;
        return [{ id: 42 }];
      },
      count: async () => 81,
    },
    { where: { tenantId: 1 }, orderBy: [{ id: "asc" }] },
    { query: { offset: "40", limit: "20" } },
    { json: (value) => (body = value) },
  );
  assert.equal(args.skip, 40);
  assert.equal(args.take, 20);
  assert.equal(body.pagination.total, 81);
  assert.equal(body.pagination.hasNextPage, true);
  assert.equal(body.data.length, 1);
});
test("new OS validates references, numbers within tenant and creates service snapshots and pending reservations together", async () => {
  const f = fixture();
  const created = await f.orders.create(user, {
    tenantId: 2,
    clientId: 1,
    description: "Reparo",
    services: [{ serviceId: 10, quantidade: 2 }],
    reserveItems: [{ itemId: 1, quantidade: 3 }],
  });
  assert.equal(created.tenantId, 1);
  assert.equal(created.number, "OS-2");
  assert.equal(created.status, "OPEN");
  assert.equal(created.serviceItems[0].totalPrice, 40);
  assert.equal(created.reserveItems[0].quantidade, 3);
  assert.equal(f.state().items[0].quantidade, 10);
  await assert.rejects(
    f.orders.create(user, { clientId: 2, description: "Outra empresa" }),
    { status: 404 },
  );
  assert.equal(f.state().orders.length, 2);
});
test("concurrent OS creation cannot duplicate numbers or reserve unavailable pieces and rolls back its sequence", async () => {
  const f = fixture();
  const input = {
    clientId: 1,
    description: "Reparo",
    reserveItems: [{ itemId: 1, quantidade: 7 }],
  };
  const results = await Promise.allSettled([
    f.orders.create(user, input),
    f.orders.create(user, input),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(f.state().orders.length, 2);
  assert.equal(
    f.state().settings.find((s) => s.key === "OS_INTERNAL_NEXT").value,
    "3",
  );
  assert.equal(f.state().reservations.length, 1);
});
test("manual OS return reverses consumption and cannot return more than was consumed", async () => {
  const f = fixture();
  await f.stock.createMovement(user, {
    itemId: 1,
    osId: 1,
    tipo: "SAIDA",
    quantidade: 3,
  });
  await f.stock.createMovement(user, {
    itemId: 1,
    osId: 1,
    tipo: "ENTRADA",
    quantidade: 2,
  });
  assert.equal(f.state().items[0].quantidade, 9);
  assert.equal(
    f.state().parts.reduce((sum, p) => sum + p.quantidade, 0),
    1,
  );
  await assert.rejects(
    f.stock.createMovement(user, {
      itemId: 1,
      osId: 1,
      tipo: "ENTRADA",
      quantidade: 2,
    }),
    { status: 409 },
  );
  assert.equal(f.state().items[0].quantidade, 9);
});
