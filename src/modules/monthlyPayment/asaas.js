const axios = require("axios");
const { timingSafeEqual } = require("node:crypto");
const { fail } = require("../finances/domain");

function configuration(env = process.env) {
  const mode = env.ASAAS_ENVIRONMENT;
  const origin = URL.parse(env.STONEFLOW_PUBLIC_ORIGIN || "");
  if (!["sandbox", "production"].includes(mode) || !env.ASAAS_API_KEY?.trim() ||
      (env.ASAAS_WEBHOOK_TOKEN?.length ?? 0) < 32 || !origin || origin.protocol !== "https:" ||
      origin.href !== origin.origin + "/" || env.ASAAS_WEBHOOK_TOKEN === env.ASAAS_API_KEY)
    fail("A contratação online ainda está indisponível.", 503);
  const graceDays = Number(env.ASAAS_GRACE_DAYS ?? 3);
  if (!Number.isInteger(graceDays) || graceDays < 0 || graceDays > 30)
    fail("A contratação online ainda está indisponível.", 503);
  return { mode, origin: origin.origin, key: env.ASAAS_API_KEY, token: env.ASAAS_WEBHOOK_TOKEN, graceDays };
}

function verifyWebhook(header, token) {
  const actual = Buffer.from(header || "");
  const expected = Buffer.from(token);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) fail("Webhook não autorizado.", 401);
}

function client(config) {
  const sandbox = config.mode === "sandbox";
  const api = axios.create({
    baseURL: sandbox ? "https://api-sandbox.asaas.com/v3" : "https://api.asaas.com/v3",
    headers: { access_token: config.key, "User-Agent": "StoneFlow ERP" },
    timeout: 7000,
    maxRedirects: 0,
  });
  async function request(method, path, options) {
    try {
      const response = await api.request({ method, url: path, ...options });
      return response.data;
    } catch (error) {
      const status = error.response?.status;
      console.error("Asaas", method, status || error.code || "request failed");
      const failure = new Error("O Asaas está indisponível para esta operação. Tente novamente em instantes.");
      failure.status = 502;
      failure.rejected = [400, 401, 403, 422].includes(status);
      throw failure;
    }
  }
  return {
    createCheckout: data => request("POST", "/checkouts", { data }),
    payment: id => request("GET", "/payments/" + encodeURIComponent(id)),
    paymentsForCheckout: id => request("GET", "/payments", { params: { checkoutSession: id, limit: 20 } }),
    checkoutUrl: id => `https://${sandbox ? "sandbox.asaas.com" : "asaas.com"}/checkoutSession/show?id=${encodeURIComponent(id)}`,
  };
}

function invoiceUrl(value) {
  const url = URL.parse(typeof value === "string" ? value : "");
  if (!url || url.protocol !== "https:" || url.username || url.password || url.port ||
      !["asaas.com", "www.asaas.com", "sandbox.asaas.com"].includes(url.hostname)) return null;
  return url.href;
}

module.exports = { configuration, client, verifyWebhook, invoiceUrl };
