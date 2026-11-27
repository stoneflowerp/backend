const axios = require("axios");
const { createHmac, timingSafeEqual } = require("node:crypto");
const { fail } = require("../finances/domain");

// Public HMAC key from the AbacatePay webhook security documentation.
const signatureKey = "t9dXRhHHo3yDEj5pVDYz0frf7q6bMKyMRmxxCPIPp3RCplBfXRxqlC6ZpiWmOqj4L63qEaeUOtrCI8P0VMUgo6iIga2ri9ogaHFs0WIIywSMg0q7RmBfybe1E5XJcfC4IW3alNqym0tXoAKkzvfEjZxV6bE0oG2zJrNNYmUCKZyV0KZ3JS8Votf9EAWWYdiDkMkpbMdPggfh1EqHlVkMiTady6jOR3hyzGEHrIz2Ret0xHKMbiqkr9HS1JhNHDX9";
function configuration(env = process.env) {
  const origin = URL.parse(env.STONEFLOW_PUBLIC_ORIGIN || "");
  const key = env.ABACATEPAY_API_KEY?.trim();
  const secret = env.ABACATEPAY_WEBHOOK_SECRET?.trim();
  const mode = env.ABACATEPAY_MODE;
  const testTenantId = env.ABACATEPAY_TEST_TENANT_ID ? Number(env.ABACATEPAY_TEST_TENANT_ID) : null;
  if (!key || !secret || secret.length < 32 || secret === key || !["test", "production"].includes(mode) ||
      !key.startsWith(mode === "test" ? "abc_dev_" : "abc_prod_") ||
      (testTenantId !== null && (!Number.isSafeInteger(testTenantId) || testTenantId <= 1)) ||
      (env.NODE_ENV === "production" && mode === "test" && testTenantId === null) ||
      !origin || origin.protocol !== "https:" || origin.href !== origin.origin + "/") return null;
  return { origin: origin.origin, key, secret, devMode: mode === "test", testTenantId };
}
const canServeTenant = (config, tenantId) => !config.devMode || config.testTenantId == null || tenantId === config.testTenantId;

function sameSecret(expected, actual) {
  if (typeof actual !== "string") return false;
  const left = Buffer.from(expected), right = Buffer.from(actual);
  return left.length === right.length && timingSafeEqual(left, right);
}
function verifyWebhook(raw, signature, suppliedSecret, config) {
  if (!sameSecret(config.secret, suppliedSecret) || !Buffer.isBuffer(raw) ||
      !sameSecret(createHmac("sha256", signatureKey).update(raw).digest("base64"), signature))
    fail("Webhook não autorizado.", 401);
}
function checkoutUrl(value) {
  const url = typeof value === "string" && URL.parse(value);
  if (!url || url.origin !== "https://app.abacatepay.com" || !url.pathname.startsWith("/pay/") || url.username || url.password)
    fail("A AbacatePay não retornou um link de pagamento válido.", 502);
  return url.href;
}

function client(config) {
  const http = axios.create({
    baseURL: "https://api.abacatepay.com/v2",
    headers: { Authorization: "Bearer " + config.key },
    timeout: 6500,
    maxRedirects: 0,
  });
  async function request(method, url, options) {
    try {
      const { data } = await http.request({ method, url, ...options });
      if (data?.success === true && data.data != null) return data.data;
    } catch {
      fail("Não foi possível consultar a AbacatePay. Tente novamente em instantes.", 502);
    }
    fail("Não foi possível consultar a AbacatePay. Tente novamente em instantes.", 502);
  }
  async function product(amount) {
    const externalId = "stoneflow-mensalidade-" + amount;
    const search = async () => {
      const rows = await request("GET", "/products/list", { params: { externalId } });
      if (!Array.isArray(rows)) fail("Resposta inválida do catálogo da AbacatePay.", 502);
      return rows.find(row => row.externalId === externalId);
    };
    let row = await search();
    if (!row) {
      try {
        row = await request("POST", "/products/create", {
          data: { externalId, name: "StoneFlow ERP · mensalidade", price: amount, currency: "BRL" },
        });
      } catch (error) {
        row = await search();
        if (!row) throw error;
      }
    }
    if (!row.id || row.price !== amount || row.currency !== "BRL" || row.status !== "ACTIVE" ||
        row.cycle != null || row.devMode !== config.devMode)
      fail("O produto da mensalidade na AbacatePay precisa ser conferido.", 502);
    return row.id;
  }
  return {
    devMode: config.devMode,
    testTenantId: config.testTenantId,
    async create(reference, amount) {
      const productId = await product(amount);
      return request("POST", "/checkouts/create", {
        data: {
          externalId: reference,
          items: [{ id: productId, quantity: 1 }],
          completionUrl: config.origin + "/subscription/retorno?reference=" + reference,
          returnUrl: config.origin + "/subscription",
        },
      });
    },
    check: id => request("GET", "/checkouts/get", { params: { id } }),
  };
}
module.exports = { configuration, client, checkoutUrl, verifyWebhook, canServeTenant };
