const { PrismaClient } = require("@prisma/client");
const { fail, id } = require("../finances/domain");
const prisma = new PrismaClient();
function quantity(value, zero = false) {
  const n = Number(value);
  if (
    value === "" ||
    value === null ||
    typeof value === "boolean" ||
    !Number.isSafeInteger(n) ||
    n < (zero ? 0 : 1) ||
    n > 2147483647
  )
    fail("Quantidade deve ser um inteiro válido");
  return n;
}
const movementType = (value) =>
  ({ Entrada: "ENTRADA", Saída: "SAIDA", Transferência: "TRANSFERENCIA" })[
    value
  ] || value;
function createService(db = prisma) {
  async function lockOrder(tx, tenantId, osId, actor) {
    if (!osId) return null;
    await tx.$queryRaw`SELECT id FROM order_services WHERE id=${id(osId)} AND "tenantId"=${id(tenantId)} FOR UPDATE`;
    const os = await tx.orderService.findFirst({
      where: { id: id(osId), tenantId: id(tenantId) },
    });
    if (!os) fail("OS não encontrada", 404);
    if (["FINISHED", "CANCELED"].includes(os.status))
      fail("OS encerrada não aceita movimentações ou reservas");
    if (actor?.role === "TECHNICIAN" && os.assignedTo !== actor.id)
      fail("Somente o técnico responsável pode movimentar peças da OS", 403);
    return os;
  }
  async function lockItem(tx, tenantId, itemId) {
    await tx.$queryRaw`SELECT id FROM item_estoques WHERE id=${id(itemId)} AND "tenantId"=${id(tenantId)} FOR UPDATE`;
    const item = await tx.itemEstoque.findFirst({
      where: { id: id(itemId), tenantId: id(tenantId) },
    });
    if (!item) fail("Item não encontrado", 404);
    if (!item.ativo) fail("Item inativo");
    return item;
  }
  async function available(tx, item) {
    const reserved = await tx.reservaEstoque.aggregate({
      where: { itemId: item.id, status: "PENDING" },
      _sum: { quantidade: true },
    });
    return item.quantidade - (reserved._sum.quantidade || 0);
  }
  async function location(tx, tenantId, value) {
    if (value === undefined || value === null || value === "") return null;
    const loc = await tx.localizacao.findFirst({
      where: { id: id(value), tenantId: id(tenantId) },
    });
    if (!loc) fail("Localização não encontrada", 404);
    return loc.id;
  }
  async function ledger(tx, user, item, tipo, amount, osId, observacao) {
    return tx.movimentacaoEstoque.create({
      data: {
        itemId: item.id,
        tipo,
        quantidade: amount,
        usuarioId: user.id,
        osId: osId ? id(osId) : null,
        observacao: observacao || null,
      },
    });
  }
  async function move(tx, user, input, { locked = false } = {}) {
    const amount = quantity(input.quantidade),
      tipo = movementType(input.tipo);
    if (!["ENTRADA", "SAIDA", "TRANSFERENCIA"].includes(tipo))
      fail(
        "Tipo de movimentação inválido; use o fluxo de reservas para reservar",
      );
    if (!locked) await lockOrder(tx, user.tenantId, input.osId, user);
    const item = await lockItem(tx, user.tenantId, input.itemId);
    const source = await location(tx, user.tenantId, input.localOrigemId),
      destination = await location(tx, user.tenantId, input.localDestinoId);
    if (source && source !== item.localizacaoId)
      fail("Origem diferente da localização atual do item");
    if (tipo === "SAIDA" && amount > (await available(tx, item)))
      fail("Estoque disponível insuficiente", 409);
    let observacao = input.observacao ?? input.observacoes;
    if (
      observacao !== undefined &&
      observacao !== null &&
      typeof observacao !== "string"
    )
      fail("Observação inválida");
    if (tipo === "ENTRADA" && item.quantidade + amount > 2147483647)
      fail("Saldo acima do limite suportado");
    if (tipo === "TRANSFERENCIA") {
      if (!source || !destination || source === destination)
        fail("Informe origem e destino diferentes");
      if (
        amount !== item.quantidade ||
        (await available(tx, item)) !== item.quantidade
      )
        fail(
          "O modelo atual permite transferir somente o saldo integral de um item sem reservas pendentes",
        );
      await tx.itemEstoque.update({
        where: { id: item.id },
        data: { localizacaoId: destination },
      });
      observacao = `Transferência de local ${source} para ${destination}. ${observacao || ""}`;
    } else {
      if (tipo === "SAIDA" && destination)
        fail("Saída não recebe local de destino");
      if (
        tipo === "ENTRADA" &&
        destination &&
        item.localizacaoId &&
        destination !== item.localizacaoId &&
        item.quantidade > 0
      )
        fail("Item já possui saldo em outro local; use transferência integral");
      await tx.itemEstoque.update({
        where: { id: item.id },
        data: {
          quantidade:
            tipo === "ENTRADA" ? { increment: amount } : { decrement: amount },
          ...(tipo === "ENTRADA" && destination
            ? { localizacaoId: destination }
            : {}),
        },
      });
    }
    if (tipo === "ENTRADA" && input.osId) {
      const consumed = await tx.orderPart.findMany({
        where: { orderId: id(input.osId), itemId: item.id },
      });
      if (consumed.reduce((sum, p) => sum + p.quantidade, 0) < amount)
        fail("Devolução maior que o consumo registrado na OS", 409);
      await tx.orderPart.create({
        data: { orderId: id(input.osId), itemId: item.id, quantidade: -amount },
      });
    }
    const result = await ledger(
      tx,
      user,
      item,
      tipo,
      amount,
      input.osId,
      observacao,
    );
    if (tipo === "SAIDA" && input.osId)
      await tx.orderPart.create({
        data: { orderId: id(input.osId), itemId: item.id, quantidade: amount },
      });
    return result;
  }
  async function reserve(tx, user, input, { locked = false } = {}) {
    if (input.status && !["PENDING", "EFFECTIVE"].includes(input.status))
      fail("Status inicial da reserva inválido");
    if (!locked) await lockOrder(tx, user.tenantId, input.osId, user);
    const item = await lockItem(tx, user.tenantId, input.itemId),
      amount = quantity(input.quantidade);
    if (amount > (await available(tx, item)))
      fail("Estoque disponível insuficiente", 409);
    const reservation = await tx.reservaEstoque.create({
      data: {
        itemId: item.id,
        usuarioId: user.id,
        osId: input.osId ? id(input.osId) : null,
        quantidade: amount,
        status: "PENDING",
      },
    });
    if (input.status === "EFFECTIVE")
      return change(tx, user, reservation.id, "EFFECTIVE", { locked: true });
    return reservation;
  }
  async function change(
    tx,
    user,
    reservationId,
    status,
    { locked = false } = {},
  ) {
    if (!["EFFECTIVE", "CANCELLED"].includes(status))
      fail("Transição de reserva inválida");
    let reservation = await tx.reservaEstoque.findFirst({
      where: { id: id(reservationId), item: { tenantId: user.tenantId } },
    });
    if (!reservation) fail("Reserva não encontrada", 404);
    if (!locked) await lockOrder(tx, user.tenantId, reservation.osId, user);
    const item = await lockItem(tx, user.tenantId, reservation.itemId);
    reservation = await tx.reservaEstoque.findFirst({
      where: { id: id(reservationId), item: { tenantId: user.tenantId } },
    });
    if (reservation.status === status) return reservation;
    if (reservation.status === "CANCELLED")
      fail("Reserva cancelada não pode ser reativada", 409);
    if (status === "EFFECTIVE") {
      if (
        reservation.status !== "PENDING" ||
        item.quantidade < reservation.quantidade
      )
        fail("Saldo físico insuficiente para efetivar reserva", 409);
      await tx.itemEstoque.update({
        where: { id: item.id },
        data: { quantidade: { decrement: reservation.quantidade } },
      });
      await ledger(
        tx,
        user,
        item,
        "SAIDA",
        reservation.quantidade,
        reservation.osId,
        `Consumo da reserva ${reservation.id}`,
      );
      if (reservation.osId)
        await tx.orderPart.create({
          data: {
            orderId: reservation.osId,
            itemId: item.id,
            quantidade: reservation.quantidade,
          },
        });
    } else if (reservation.status === "EFFECTIVE") {
      await tx.itemEstoque.update({
        where: { id: item.id },
        data: { quantidade: { increment: reservation.quantidade } },
      });
      await ledger(
        tx,
        user,
        item,
        "ENTRADA",
        reservation.quantidade,
        reservation.osId,
        `Devolução da reserva ${reservation.id}`,
      );
      if (reservation.osId)
        await tx.orderPart.create({
          data: {
            orderId: reservation.osId,
            itemId: item.id,
            quantidade: -reservation.quantidade,
          },
        });
    }
    return tx.reservaEstoque.update({
      where: { id: reservation.id },
      data: { status },
    });
  }
  return {
    db,
    lockOrder,
    lockItem,
    available,
    location,
    ledger,
    move,
    reserve,
    change,
    createMovement: (user, input) =>
      db.$transaction((tx) => move(tx, user, input)),
    createReservation: (user, input) =>
      db.$transaction((tx) => reserve(tx, user, input)),
    changeReservation: (user, key, status) =>
      db.$transaction((tx) => change(tx, user, key, status)),
  };
}
module.exports = { ...createService(), createService, quantity, movementType };
