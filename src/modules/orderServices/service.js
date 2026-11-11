const { PrismaClient } = require("@prisma/client");
const { fail, id, date, cents } = require("../finances/domain");
const stockModule = require("../inventory/service");
const prisma = new PrismaClient();
const transitions = {
  OPEN: ["IN_PROGRESS", "PENDING", "FINISHED", "CANCELED"],
  IN_PROGRESS: ["PENDING", "FINISHED", "CANCELED"],
  PENDING: ["IN_PROGRESS", "FINISHED", "CANCELED"],
  FINISHED: [],
  CANCELED: [],
};
function allowed(from, to) {
  if (!transitions[from] || !transitions[from].includes(to))
    fail("Transição de status inválida", 409);
}
function quantities(rows) {
  if (!Array.isArray(rows)) fail("Lista de peças inválida");
  const map = new Map();
  for (const row of rows) {
    const key = id(row.itemId);
    map.set(key, (map.get(key) || 0) + stockModule.quantity(row.quantidade));
  }
  return [...map].sort((a, b) => a[0] - b[0]);
}
function createService(db = prisma) {
  const stock = stockModule.createService(db);
  const include = {
    client: true,
    technician: { select: { id: true, name: true } },
    equipment: true,
    equipmentList: { include: { equipment: true } },
    type: true,
    statusHistory: { orderBy: { changedAt: "desc" } },
    serviceItems: { include: { service: true } },
    reservaEstoques: { include: { item: true } },
    orderParts: { include: { item: true } },
    quotes: { where: { appliedToOrder: true }, select: { id: true }, take: 1 },
    expenses: true,
  };
  async function get(tenantId, key, tx = db) {
    const order = await tx.orderService.findFirst({
      where: { id: id(key), tenantId: id(tenantId) },
      include,
    });
    if (!order) fail("OS não encontrada", 404);
    return {
      ...order,
      reserveItems: order.reservaEstoques.filter((r) => r.status === "PENDING"),
    };
  }
  function authorize(user, order) {
    if (!["ADMIN", "TENANT_ADMIN", "SALES", "TECHNICIAN"].includes(user.role))
      fail("Acesso negado", 403);
    if (user.role === "TECHNICIAN" && order?.assignedTo !== user.id)
      fail("Somente o técnico responsável pode executar a OS", 403);
  }
  async function references(tx, tenantId, input, current = {}) {
    const clientId = id(input.clientId ?? current.clientId);
    if (
      !(await tx.client.findFirst({
        where: {
          id: clientId,
          tenantId,
          ...(current.id && clientId === current.clientId
            ? {}
            : { status: "ATIVO" }),
        },
      }))
    )
      fail("Cliente ativo não encontrado", 404);
    const equipmentId =
      input.equipmentId !== undefined
        ? input.equipmentId
          ? id(input.equipmentId)
          : null
        : current.equipmentId;
    if (
      equipmentId &&
      !(await tx.equipment.findFirst({
        where: { id: equipmentId, tenantId, clientId },
      }))
    )
      fail("Aparelho não pertence ao cliente desta empresa");
    const assignedTo =
      input.assignedTo !== undefined
        ? input.assignedTo
          ? id(input.assignedTo)
          : null
        : current.assignedTo;
    if (
      assignedTo &&
      !(await tx.user.findFirst({
        where: { id: assignedTo, tenantId, role: "TECHNICIAN" },
      }))
    )
      fail("Técnico inválido");
    const typeId =
      input.orderTypeId !== undefined
        ? input.orderTypeId
          ? id(input.orderTypeId)
          : null
        : current.typeId;
    if (
      typeId &&
      !(await tx.orderType.findFirst({ where: { id: typeId, tenantId } }))
    )
      fail("Tipo de OS inválido");
    const refs = {
      clientId,
      equipmentId: equipmentId ?? null,
      assignedTo: assignedTo ?? null,
      typeId: typeId ?? null,
    };
    if (input.technicianIds?.length > 1)
      fail("Uma OS possui um técnico responsável");
    if (input.equipmentIds !== undefined) {
      if (!Array.isArray(input.equipmentIds)) fail("Aparelhos inválidos");
      const keys = [...new Set(input.equipmentIds.map(id))];
      for (const key of keys)
        if (
          !(await tx.equipment.findFirst({
            where: { id: key, clientId, tenantId },
          }))
        )
          fail("Aparelho não pertence ao cliente");
      refs.equipmentList = {
        ...(current.id ? { deleteMany: {} } : {}),
        create: keys.map((equipmentId) => ({ equipmentId })),
      };
    } else if (current.equipmentList)
      for (const relation of current.equipmentList)
        if (
          !(await tx.equipment.findFirst({
            where: { id: relation.equipmentId, clientId, tenantId },
          }))
        )
          fail("Aparelho vinculado pertence a outro cliente");
    return refs;
  }
  async function serviceItems(tx, tenantId, rows) {
    if (!Array.isArray(rows)) fail("Serviços inválidos");
    const seen = new Set(),
      result = [];
    for (const row of rows) {
      const key = id(row.serviceId);
      if (seen.has(key)) fail("Serviço duplicado");
      seen.add(key);
      const svc = await tx.service.findFirst({
        where: { id: key, tenantId, active: true },
      });
      if (!svc) fail("Serviço ativo não encontrado");
      const qty = Number(row.quantidade ?? row.quantity);
      if (!Number.isFinite(qty) || qty <= 0)
        fail("Quantidade de serviço inválida");
      const unitPrice = cents(row.unitPrice ?? svc.price ?? 0) / 100;
      result.push({
        serviceId: key,
        quantity: qty,
        unitPrice,
        totalPrice: Math.round(qty * unitPrice * 100) / 100,
        notes: row.notes || null,
      });
    }
    return result;
  }
  function fields(input) {
    const data = {};
    for (const name of [
      "description",
      "entryCondition",
      "unit",
      "physicalNumber",
      "report",
      "pendingReason",
    ])
      if (input[name] !== undefined) {
        if (input[name] !== null && typeof input[name] !== "string")
          fail("Campo inválido: " + name);
        if (name === "description" && !input[name]?.trim())
          fail("Descrição obrigatória");
        data[name] = input[name];
      }
    for (const name of ["scheduledFor", "slaDeadline"])
      if (input[name] !== undefined) data[name] = date(input[name]);
    if (input.billingValue !== undefined)
      data.billingValue =
        input.billingValue === null ? null : cents(input.billingValue) / 100;
    if (input.checklist !== undefined || input.checklistResponses !== undefined)
      data.checklistResponses = input.checklist ?? input.checklistResponses;
    return data;
  }
  async function create(user, input, transaction) {
    authorize(user);
    if (user.role === "TECHNICIAN") fail("Acesso negado", 403);
    if (typeof input.description !== "string" || !input.description.trim())
      fail("Descrição obrigatória");
    if (input.status === "PENDING" && !input.pendingReason?.trim())
      fail("Informe o motivo da pendência");
    if (
      input.status &&
      !["OPEN", "IN_PROGRESS", "PENDING"].includes(input.status)
    )
      fail("Status inicial inválido");
    const write = async (tx) => {
      await tx.$queryRaw`SELECT id FROM tenants WHERE id=${id(user.tenantId)} FOR UPDATE`;
      const refs = await references(tx, user.tenantId, input),
        data = fields(input);
      const settings = await tx.systemSetting.findMany({
        where: {
          tenantId: user.tenantId,
          key: {
            in: ["OS_INTERNAL_NEXT", "OS_PHYSICAL_AUTO", "OS_PHYSICAL_NEXT"],
          },
        },
      });
      const settingsMap = Object.fromEntries(
        settings.map((s) => [s.key, s.value]),
      );
      const last = settingsMap.OS_INTERNAL_NEXT
        ? null
        : await tx.orderService.findFirst({
            where: { tenantId: user.tenantId },
            orderBy: { id: "desc" },
            select: { id: true },
          });
      let next = Number(settingsMap.OS_INTERNAL_NEXT || (last?.id || 0) + 1);
      if (!Number.isSafeInteger(next) || next < 1)
        fail("Sequência interna inválida");
      while (
        await tx.orderService.findFirst({
          where: { tenantId: user.tenantId, number: "OS-" + next },
          select: { id: true },
        })
      )
        next++;
      await tx.systemSetting.upsert({
        where: {
          tenantId_key: { tenantId: user.tenantId, key: "OS_INTERNAL_NEXT" },
        },
        create: {
          tenantId: user.tenantId,
          key: "OS_INTERNAL_NEXT",
          value: String(next + 1),
        },
        update: { value: String(next + 1) },
      });
      if (settingsMap.OS_PHYSICAL_AUTO === "true") {
        const n = Number(settingsMap.OS_PHYSICAL_NEXT);
        if (!Number.isSafeInteger(n) || n < 1)
          fail("Configure a numeração física");
        data.physicalNumber = String(n);
        await tx.systemSetting.upsert({
          where: {
            tenantId_key: { tenantId: user.tenantId, key: "OS_PHYSICAL_NEXT" },
          },
          create: {
            tenantId: user.tenantId,
            key: "OS_PHYSICAL_NEXT",
            value: String(n + 1),
          },
          update: { value: String(n + 1) },
        });
      }
      const services = await serviceItems(
        tx,
        user.tenantId,
        input.services ?? [],
      );
      const status = input.status ?? "OPEN";
      const order = await tx.orderService.create({
        data: {
          tenantId: user.tenantId,
          number: "OS-" + next,
          ...refs,
          ...data,
          status,
          startedAt: status === "IN_PROGRESS" ? new Date() : null,
          statusHistory: { create: { status, changedBy: user.id } },
          serviceItems: { create: services },
        },
      });
      for (const [itemId, quantidade] of quantities(input.reserveItems ?? []))
        await stock.reserve(
          tx,
          user,
          { itemId, quantidade, osId: order.id },
          { locked: true },
        );
      return get(user.tenantId, order.id, tx);
    };
    return transaction ? write(transaction) : db.$transaction(write);
  }
  async function update(user, key, input, transaction) {
    for (const field of ["reserveItems", "partsUsed"])
      if (input[field] !== undefined && !Array.isArray(input[field]))
        fail("Lista inválida: " + field);
    const write = async (tx) => {
      await tx.$queryRaw`SELECT id FROM order_services WHERE id=${id(key)} AND "tenantId"=${id(user.tenantId)} FOR UPDATE`;
      const current = await get(user.tenantId, key, tx);
      authorize(user, current);
      if (["FINISHED", "CANCELED"].includes(current.status)) {
        if (
          input.status === current.status &&
          Object.keys(input).every((k) => k === "status")
        )
          return current;
        fail("OS encerrada é somente leitura", 409);
      }
      const target = input.status ?? current.status;
      if (target !== current.status) allowed(current.status, target);
      if (
        target === "PENDING" &&
        !(input.pendingReason ?? current.pendingReason)?.trim()
      )
        fail("Informe o motivo da pendência");
      const refs = await references(tx, user.tenantId, input, current),
        data = fields(input);
      if (current.quotes?.length && (
        refs.clientId !== current.clientId || refs.equipmentId !== (current.equipmentId ?? null) ||
        input.services !== undefined ||
        (input.billingValue !== undefined && (data.billingValue ?? null) !== (current.billingValue ?? null))
      )) fail("Os dados comerciais desta OS seguem o orçamento aprovado", 409);
      if (
        user.role === "TECHNICIAN" &&
        (refs.clientId !== current.clientId ||
          refs.assignedTo !== current.assignedTo ||
          input.services !== undefined ||
          (input.billingValue !== undefined &&
            (data.billingValue ?? null) !== (current.billingValue ?? null)) ||
          refs.typeId !== (current.typeId ?? null) ||
          refs.equipmentId !== (current.equipmentId ?? null))
      )
        fail("Técnico não pode alterar cliente, responsável ou valores", 403);
      const financiallyLocked =
        (await tx.invoice.count({
          where: { orderServiceId: current.id, status: { not: "cancelada" } },
        })) ||
        (await tx.orderInvoice.count({ where: { orderId: current.id } }));
      if (
        financiallyLocked &&
        ["clientId", "services", "billingValue"].some(
          (k) =>
            input[k] !== undefined &&
            (k === "services" || input[k] !== current[k]),
        )
      )
        fail("Concilie o faturamento antes de alterar cliente ou valores", 409);
      if (input.services !== undefined) {
        const services = await serviceItems(tx, user.tenantId, input.services);
        await tx.orderServiceItem.deleteMany({
          where: { orderServiceId: current.id },
        });
        if (services.length)
          await tx.orderServiceItem.createMany({
            data: services.map((i) => ({ ...i, orderServiceId: current.id })),
          });
      }
      const lockIds = new Set([
        ...current.reservaEstoques.map((r) => r.itemId),
        ...current.orderParts.map((p) => p.itemId),
        ...(input.reserveItems || []).map((r) => id(r.itemId)),
        ...(input.partsUsed || []).map((r) => id(r.itemId)),
      ]);
      for (const itemId of [...lockIds].sort((a, b) => a - b))
        await stock.lockItem(tx, user.tenantId, itemId);
      const pending = current.reservaEstoques.filter(
        (r) => r.status === "PENDING",
      );
      if (
        input.reserveItems !== undefined &&
        target !== "FINISHED" &&
        target !== "CANCELED"
      ) {
        for (const r of [...pending].sort((a, b) => a.itemId - b.itemId))
          await stock.change(tx, user, r.id, "CANCELLED", { locked: true });
        for (const [itemId, quantidade] of quantities(input.reserveItems))
          await stock.reserve(
            tx,
            user,
            { itemId, quantidade, osId: current.id },
            { locked: true },
          );
      }
      if (target === "FINISHED") {
        const report = input.report ?? input.description ?? current.report;
        if (!report?.trim()) fail("Informe o laudo ou relato de conclusão");
        data.report = report;
        const type = refs.typeId
          ? await tx.orderType.findFirst({
              where: { id: refs.typeId, tenantId: user.tenantId },
              include: { checklist: true },
            })
          : null;
        const answers =
          data.checklistResponses ?? current.checklistResponses ?? {};
        for (const q of type?.checklistTemplate || type?.checklist || []) {
          const key = "checklist_" + (q.id ?? q.label ?? q.question);
          if (
            q.required &&
            (answers[key] === undefined ||
              answers[key] === null ||
              answers[key] === "")
          )
            fail("Preencha o checklist obrigatório");
        }
        if (input.partsUsed === undefined) {
          for (const r of [...pending].sort((a, b) => a.itemId - b.itemId))
            await stock.change(tx, user, r.id, "EFFECTIVE", { locked: true });
        } else {
          const requested = new Map(quantities(input.partsUsed)),
            consumed = new Map();
          for (const part of current.orderParts)
            consumed.set(
              part.itemId,
              (consumed.get(part.itemId) || 0) + part.quantidade,
            );
          for (const [key, amount] of consumed)
            if ((requested.get(key) || 0) < amount)
              fail(
                "Quantidade utilizada menor que o consumo já registrado; faça a devolução antes de concluir",
              );
          for (const r of [...pending].sort((a, b) => a.itemId - b.itemId))
            await stock.change(tx, user, r.id, "CANCELLED", { locked: true });
          for (const [itemId, amount] of [...requested].sort(
            (a, b) => a[0] - b[0],
          )) {
            const extra = amount - (consumed.get(itemId) || 0);
            if (extra > 0)
              await stock.move(
                tx,
                user,
                {
                  itemId,
                  quantidade: extra,
                  tipo: "SAIDA",
                  osId: current.id,
                  observacao: "Consumo na conclusão da OS",
                },
                { locked: true },
              );
          }
        }
        data.closedAt = new Date();
        data.closedBy = user.id;
      }
      if (target === "CANCELED") {
        const reason = input.cancelReason ?? input.report;
        if (typeof reason !== "string" || !reason.trim())
          fail("Informe o motivo do cancelamento");
        data.report = reason.trim();
        if (financiallyLocked)
          fail("Concilie ou cancele a fatura antes de cancelar a OS", 409);
        for (const r of [...current.reservaEstoques].sort(
          (a, b) => a.itemId - b.itemId,
        ))
          if (r.status !== "CANCELLED")
            await stock.change(tx, user, r.id, "CANCELLED", { locked: true });
        const parts = await tx.orderPart.findMany({
            where: { orderId: current.id },
          }),
          remaining = new Map();
        for (const p of parts)
          remaining.set(
            p.itemId,
            (remaining.get(p.itemId) || 0) + p.quantidade,
          );
        for (const [itemId, amount] of [...remaining].sort(
          (a, b) => a[0] - b[0],
        ))
          if (amount > 0) {
            await stock.move(
              tx,
              user,
              {
                itemId,
                quantidade: amount,
                tipo: "ENTRADA",
                osId: current.id,
                observacao: "Devolução por cancelamento da OS",
              },
              { locked: true },
            );
          }
        data.closedAt = new Date();
        data.closedBy = user.id;
      }
      if (target !== current.status) {
        data.status = target;
        data.statusHistory = { create: { status: target, changedBy: user.id } };
        if (target === "IN_PROGRESS" && !current.startedAt)
          data.startedAt = new Date();
      }
      if (input.location !== undefined) {
        const l = input.location;
        if (
          !l ||
          !Number.isFinite(l.latitude) ||
          !Number.isFinite(l.longitude) ||
          Math.abs(l.latitude) > 90 ||
          Math.abs(l.longitude) > 180
        )
          fail("Coordenadas inválidas");
        data.startLocation = l;
      }
      await tx.orderService.update({
        where: { id: current.id },
        data: { ...refs, ...data },
      });
      return get(user.tenantId, current.id, tx);
    };
    return transaction ? write(transaction) : db.$transaction(write);
  }
  return { db, get, create, update, include };
}
module.exports = { ...createService(), createService, allowed, quantities };
