const express = require("express");
const { fail } = require("../finances/domain");
const { rateLimit } = require("../monthlyPayment/rateLimit");
const gateway = require("./gateway");
const service = require("./service");
const router = express.Router();

const handle = operation => async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const config = gateway.configuration();
    if (!config) fail("O pagamento pela AbacatePay está indisponível.", 503);
    await operation(req, res, gateway.client(config), config);
  } catch (error) {
    if (!error.status) console.error("Falha na mensalidade AbacatePay", error.code ?? error.name);
    res.status(error.status || 500).json({ error: error.status ? error.message : "Não foi possível processar a mensalidade." });
  }
};
router.post("/billing/abacatepay/checkout", rateLimit(), handle(async (req, res, provider) => {
  res.json(await service.start(req.body?.token, provider));
}));
router.post("/billing/abacatepay/confirm", rateLimit(), handle(async (req, res, provider) => {
  res.json({ ...await service.confirm(req.body?.reference, provider), testMode: provider.devMode });
}));
router.post("/webhooks/abacatepay", handle(async (req, res, provider, config) => {
  gateway.verifyWebhook(req.abacateRawBody, req.get("X-Webhook-Signature"),
    req.get("X-Webhook-Secret") ?? req.query.webhookSecret, config);
  await service.webhook(req.body, provider);
  res.json({ received: true });
}));
module.exports = router;
