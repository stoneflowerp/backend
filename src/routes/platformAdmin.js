const express = require("express");
const { authenticate } = require("../modules/auth/middleware/middleware");
const { requirePlatformAdmin } = require("../modules/platformAdmin/policy");
const service = require("../modules/platformAdmin/service");
const { PrismaClient } = require("@prisma/client");
const router = express.Router();
const adminUrl = process.env.PLATFORM_ADMIN_DATABASE_URL;
const mutations = adminUrl
  ? service.createService(new PrismaClient({ datasourceUrl: adminUrl }), service.provisionRestricted)
  : service;

function handle(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res, next);
    } catch (error) {
      if (error.code === "P2002")
        return res.status(409).json({ error: "Identificador ou documento da empresa já cadastrado." });
      if (error.code === "P2010" && error.meta?.code === "25006")
        return res.status(403).json({
          code: "DATABASE_READ_ONLY",
          error: "Esta conexão com o banco é somente leitura. Para salvar alterações, use o painel publicado do StoneFlow.",
        });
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
  res.status(201).json(await mutations.createTenant(req.body, req.user.email))));
router.patch("/tenants/:id", handle(async (req, res) =>
  res.json(await mutations.updateTenant(req.params.id, req.body, req.user.email))));
router.get("/tenants/:id/history", handle(async (req, res) =>
  res.json(await service.history(req.params.id, req.query))));

module.exports = router;
