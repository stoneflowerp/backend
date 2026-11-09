const express = require("express");
const { rateLimit } = require("./rateLimit");
const asaas = require("./asaas");
const service = require("./service");
const router = express.Router();

function handle(operation) {
  return async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      await operation(req, res);
    } catch (error) {
      if (!error.status) console.error("Falha no faturamento comercial", error.code || error.errorCode || error.name);
      if (error.name === "PrismaClientInitializationError")
        return res.status(503).json({ error: "O banco de dados está indisponível. Tente novamente em instantes." });
      res.status(error.status || 500).json({ error: error.status ? error.message : "Não foi possível concluir a operação." });
    }
  };
}

router.post("/billing/checkout", rateLimit(), handle(async (req, res) => {
  const config = asaas.configuration();
  const result = await service.start(req.body, asaas.client(config), config);
  res.status(201).json(result);
}));

router.get("/billing/checkout/:reference", handle(async (req, res) => {
  res.json(await service.status(req.params.reference));
}));

router.post("/webhooks/asaas", handle(async (req, res) => {
  const config = asaas.configuration();
  asaas.verifyWebhook(req.get("asaas-access-token"), config.token);
  await service.webhook(req.body, asaas.client(config), config);
  res.json({ received: true });
}));

module.exports = router;
