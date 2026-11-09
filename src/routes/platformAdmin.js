const express = require("express");
const { createAuth } = require("../modules/platformAdmin/auth");
const service = require("../modules/platformAdmin/service");
const router = express.Router();
const auth = createAuth();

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
router.post("/login", handle(async (req, res) => res.json(await auth.login(req.body))));
router.use(handle(async (req, _res, next) => {
  req.platformActor = auth.authenticate(req.get("Authorization"));
  next();
}));
router.get("/me", (req, res) => res.json({ email: req.platformActor }));
router.get("/tenants", handle(async (req, res) => res.json(await service.tenants(req.query))));
router.post("/tenants", handle(async (req, res) =>
  res.status(201).json(await service.createTenant(req.body, req.platformActor))));
router.patch("/tenants/:id", handle(async (req, res) =>
  res.json(await service.updateTenant(req.params.id, req.body, req.platformActor))));
router.get("/tenants/:id/history", handle(async (req, res) =>
  res.json(await service.history(req.params.id, req.query))));

module.exports = router;
