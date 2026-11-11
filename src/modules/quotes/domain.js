const { fail, id } = require("../finances/domain");

const permissions = {
  view: ["ADMIN", "TENANT_ADMIN", "SALES", "TECHNICIAN", "USER"],
  edit: ["ADMIN", "TENANT_ADMIN", "SALES", "TECHNICIAN"],
  decide: ["ADMIN", "TENANT_ADMIN", "SALES"],
  cancel: ["ADMIN", "TENANT_ADMIN", "SALES"],
  manage: ["ADMIN", "TENANT_ADMIN"],
};
const can = (user, action) => permissions[action].includes(user.role);
function requirePermission(user, action) {
  if (!can(user, action)) fail("Sem permissão para esta ação", 403);
}
const transitions = {
  RASCUNHO: ["ENVIADO", "CANCELADO", "SUBSTITUIDO"],
  ENVIADO: ["APROVADO", "REPROVADO", "EXPIRADO", "CANCELADO", "SUBSTITUIDO"],
  REPROVADO: ["SUBSTITUIDO"],
  EXPIRADO: ["SUBSTITUIDO"],
  APROVADO: ["CONVERTIDO_EM_OS", "CANCELADO"],
};
function transition(from, to) {
  if (!transitions[from]?.includes(to)) fail("Transição de orçamento inválida", 409);
}
function integer(value, label, min = 0, max = 1_000_000_000) {
  if (!Number.isSafeInteger(value) || value < min || value > max)
    fail(label + " inválido");
  return value;
}
function text(value, label, max, required = false) {
  if (value == null && !required) return null;
  if (typeof value !== "string" || value.length > max || (required && !value.trim()))
    fail(label + " inválido");
  return value.trim() || null;
}
function item(raw) {
  if (!raw || !["PART", "SERVICE"].includes(raw.type)) fail("Tipo de item inválido");
  const quantity = integer(raw.quantity, "Quantidade", 1, 10000);
  const unitCents = integer(raw.unitCents, "Preço unitário");
  const gross = integer(quantity * unitCents, "Total bruto do item");
  const discountCents = discount(raw, gross);
  if (raw.optional !== undefined && typeof raw.optional !== "boolean") fail("Item opcional inválido");
  return {
    type: raw.type,
    partId: raw.type === "PART" ? id(raw.partId) : null,
    serviceId: raw.type === "SERVICE" ? id(raw.serviceId) : null,
    description: text(raw.description, "Descrição", 240, true),
    quantity, unitCents, discountCents,
    totalCents: gross - discountCents,
    optional: raw.optional === true,
  };
}
function discount(raw, base) {
  if (raw.discountBps != null && raw.discountCents != null) fail("Informe um formato de desconto");
  return raw.discountBps == null
    ? integer(raw.discountCents ?? 0, "Desconto", 0, base)
    : Math.round(base * integer(raw.discountBps, "Percentual de desconto", 0, 10000) / 10000);
}
function totals(items, discountCents, surchargeCents) {
  const subtotalCents = integer(items.reduce((sum, row) => sum + row.totalCents, 0), "Subtotal");
  return {
    subtotalCents,
    totalCents: integer(subtotalCents - integer(discountCents, "Desconto", 0, subtotalCents) + integer(surchargeCents, "Acréscimos"), "Total"),
  };
}
function approval(quote, optionalIds) {
  if (!Array.isArray(optionalIds)) fail("Itens opcionais inválidos");
  const optional = new Set(optionalIds.map(id));
  if ([...optional].some(key => !quote.items.some(row => row.id === key && row.optional)))
    fail("Item opcional inválido");
  const selected = quote.items.filter(row => !row.optional || optional.has(row.id));
  if (!selected.length) fail("Selecione pelo menos um item");
  const amounts = totals(selected, quote.discountCents, quote.surchargeCents);
  return { selected, ...amounts };
}
const defaults = { validityDays: 7, warrantyDays: 0, discountLimitBps: 0, terms: "", diagnosticCents: 0, logoUrl: "" };
const saoPauloDay = value => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(value);
const dateOnly = value => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail("Data inválida");
  const parsed = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== value) fail("Data inválida");
  return parsed;
};
const validThrough = value => new Date(+dateOnly(value) + 27 * 3600000);
module.exports = { can, requirePermission, transition, integer, text, item, discount, totals, approval, defaults, dateOnly, saoPauloDay, validThrough };
