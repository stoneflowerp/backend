const express = require("express");
const { authenticate } = require("../modules/auth/middleware/middleware");
const { requirePlatformAdmin } = require("../modules/platformAdmin/policy");
const service = require("../modules/platformAdmin/service");
const router = express.Router();

function handle(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res, next);
    } catch (error) {
      if (error.code === "P2002")
        return res.status(409).json({ error: "Identificador ou documento da empresa já cadastrado." });
      if (!error.status) console.error("Falha na administração da plataforma", error.code || error.name);
      return res.status(error.status || 500).json({ error: error.status ? error.message : "Falha na operação administrativa." });
    }
  };
}

router.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
router.use(authenticate, requirePlatformAdmin);
router.get("/tenants", handle(async (req, res) => res.json(await service.tenants(req.query))));
router.post("/tenants", handle(async (req, res) =>
  res.status(201).json(await service.createTenant(req.body, req.user.email))));
router.patch("/tenants/:id", handle(async (req, res) =>
  res.json(await service.updateTenant(req.params.id, req.body, req.user.email))));
router.get("/tenants/:id/history", handle(async (req, res) =>
  res.json(await service.history(req.params.id, req.query))));

module.exports = router;
