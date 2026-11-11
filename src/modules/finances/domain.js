const fail = (message, status = 400) => {
  const error = new Error(message);
  error.status = status;
  throw error;
};
function id(value) {
  if (
    !/^\d+$/.test(String(value)) ||
    !Number.isSafeInteger(Number(value)) ||
    Number(value) <= 0
  )
    fail("ID inválido");
  return Number(value);
}
function cents(value, label = "Valor") {
  if (
    !["number", "string"].includes(typeof value) ||
    String(value).trim() === ""
  )
    fail(`${label} inválido`);
  const number = Number(value);
  const result = Math.round((number + Number.EPSILON) * 100);
  if (
    !Number.isFinite(number) ||
    number < 0 ||
    !Number.isSafeInteger(result) ||
    result > 100000000000
  )
    fail(`${label} inválido`);
  return result;
}
function date(value, fallback = null) {
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) fail("Data inválida");
  if (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    parsed.toISOString().slice(0, 10) !== value
  )
    fail("Data inválida");
  return parsed;
}
const day = (value) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
// Due dates represent calendar dates, not instants. Date-only inputs are stored at UTC midnight.
const dueDay = (value) => new Date(value).toISOString().slice(0, 10);
function view(invoice, now = new Date()) {
  const payments = invoice.payments || [];
  const paid = payments.reduce((sum, p) => sum + cents(p.amount), 0);
  const total = cents(invoice.total);
  const remaining = Math.max(0, total - paid);
  let status = invoice.status;
  if (!["cancelada", "rascunho"].includes(status)) {
    status =
      remaining === 0
        ? "paga"
        : invoice.dueDate && dueDay(invoice.dueDate) < day(now)
          ? "vencida"
          : paid > 0
            ? "pago_parcial"
            : "emitida";
  }
  return {
    ...invoice,
    amount: total / 100,
    amountPaid: paid / 100,
    remaining: remaining / 100,
    status,
    paidAt:
      remaining === 0 && paid > 0
        ? payments.reduce(
            (latest, p) =>
              !latest || new Date(p.paidAt) > new Date(latest)
                ? p.paidAt
                : latest,
            null,
          )
        : null,
    client: invoice.orderService?.client?.name || "-",
    daysSinceDue: invoice.dueDate
      ? Math.max(
          0,
          Math.round(
            (Date.parse(day(now)) - Date.parse(dueDay(invoice.dueDate))) /
              86400000,
          ),
        )
      : 0,
  };
}
function totals({
  subtotal = 0,
  partsTotal = 0,
  expensesTotal = 0,
  discount = 0,
  taxRate = 0,
}) {
  const base = cents(subtotal) + cents(partsTotal) + cents(expensesTotal);
  const reduction = cents(discount, "Desconto");
  const rate = Number(taxRate);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100 || reduction > base)
    fail("Desconto ou imposto inválido");
  const tax = Math.round(((base - reduction) * rate) / 100);
  const total = base - reduction + tax;
  if (total <= 0) fail("O total da fatura deve ser positivo");
  return {
    subtotal: cents(subtotal) / 100,
    partsTotal: cents(partsTotal) / 100,
    expensesTotal: cents(expensesTotal) / 100,
    discount: reduction / 100,
    taxRate: rate,
    taxAmount: tax / 100,
    total: total / 100,
  };
}
const methods = new Set([
  "PIX",
  "BOLETO",
  "CARTAO",
  "CARTAO_CREDITO",
  "CARTAO_DEBITO",
  "TRANSFERENCIA",
  "DINHEIRO",
  "TED",
  "DOC",
  "NAO_INFORMADO",
]);
function method(value = "NAO_INFORMADO") {
  if (!methods.has(value)) fail("Forma de pagamento inválida");
  return value;
}
function receiptDate(value) {
  const parsed = date(value, new Date());
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(value + "T00:00:00-03:00")
    : parsed;
}
module.exports = {
  fail,
  id,
  cents,
  date,
  day,
  dueDay,
  view,
  totals,
  method,
  receiptDate,
};
