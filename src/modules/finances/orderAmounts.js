const { cents } = require("./domain");

const billableRelations = (tenantId) => ({
  serviceItems: {
    include: { service: { select: { price: true } } },
  },
  expenses: { select: { approved: true, amount: true } },
  orderParts: {
    where: { item: { tenantId } },
    select: {
      itemId: true,
      quantidade: true,
      item: { select: { nome: true, precoVenda: true } },
    },
  },
  quotes: {
    where: { tenantId, appliedToOrder: true, status: "CONVERTIDO_EM_OS" },
    select: {
      discountCents: true, surchargeCents: true,
      items: { where: { accepted: true }, select: { type: true, partId: true, quantity: true, totalCents: true } },
    },
    take: 1,
  },
});

function orderAmounts(order) {
  const serviceTotal = order.serviceItems.reduce((sum, item) =>
    sum + cents(item.totalPrice ?? (item.unitPrice ?? item.service?.price ?? 0) * item.quantity),
  0);
  // The OS value historically represents the service amount when there are no itemized services.
  const subtotal = order.serviceItems.length ? serviceTotal : cents(order.billingValue ?? 0);
  const expensesTotal = order.expenses
    .filter((expense) => expense.approved)
    .reduce((sum, expense) => sum + cents(expense.amount), 0);
  const consumption = new Map();
  for (const part of order.orderParts) {
    const quantity = (consumption.get(part.itemId)?.quantity ?? 0) + part.quantidade;
    consumption.set(part.itemId, { ...part.item, quantity });
  }
  const agreement = order.quotes?.[0];
  if (agreement) {
    const parts = agreement.items.filter(item => item.type === "PART");
    const agreedServices = agreement.items.filter(item => item.type === "SERVICE")
      .reduce((sum, item) => sum + item.totalCents, 0);
    const agreedParts = parts.reduce((sum, item) => sum + item.totalCents, 0);
    const usageMatches = parts.every(item => consumption.get(item.partId)?.quantity === item.quantity) &&
      [...consumption].every(([id, item]) => item.quantity === 0 || parts.some(part => part.partId === id));
    return {
      serviceTotal: agreedServices / 100, subtotal: agreedServices / 100, partsTotal: agreedParts / 100,
      expensesTotal: 0, surcharge: agreement.surchargeCents / 100, agreedDiscount: agreement.discountCents / 100,
      total: usageMatches ? (agreedServices + agreedParts + agreement.surchargeCents - agreement.discountCents) / 100 : null,
      unpricedParts: [], usageMismatch: !usageMatches,
    };
  }
  const unpricedParts = [];
  let partsTotal = 0;
  for (const [id, item] of consumption) {
    if (item.quantity <= 0) continue;
    if (item.precoVenda == null) unpricedParts.push({ id, name: item.nome });
    else partsTotal += cents(item.precoVenda, "Preço de venda") * item.quantity;
  }
  return {
    serviceTotal: serviceTotal / 100,
    subtotal: subtotal / 100,
    partsTotal: partsTotal / 100,
    expensesTotal: expensesTotal / 100,
    total: unpricedParts.length ? null : (subtotal + partsTotal + expensesTotal) / 100,
    unpricedParts,
  };
}

module.exports = { billableRelations, orderAmounts };
