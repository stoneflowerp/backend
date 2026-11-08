const express = require("express");
const { authenticate } = require("../modules/auth/middleware/middleware");
const { handler } = require("../modules/finances/invoiceController");
const service = require("../modules/nfse/service");
const router = express.Router();

router.use(authenticate, (req, res, next) => {
  if (!["ADMIN", "TENANT_ADMIN"].includes(req.user.role))
    return res.status(403).json({ error: "Somente administradores podem acessar o fiscal." });
  next();
});
router.get("/:id", handler(async (req, res) => res.json(await service.info(req.user.tenantId, req.params.id))));
router.post("/:id/link", handler(async (req, res) =>
  res.json(await service.link(req.user.tenantId, req.params.id, req.body?.xml))));
router.post("/:id/emit", handler(async (req, res) =>
  res.json(await service.emit(req.user.tenantId, req.params.id, req.body))));
router.post("/:id/reconcile/:environment", handler(async (req, res) =>
  res.json(await service.reconcile(req.user.tenantId, req.params.id, req.params.environment))));
router.get("/:id/xml/:environment", handler(async (req, res) => {
  const document = await service.download(req.user.tenantId, req.params.id, req.params.environment);
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Cache-Control", "no-store");
  res.attachment("nfse-" + document.accessKey + ".xml").send(document.xml);
}));

module.exports = router;
