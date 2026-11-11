const express = require("express");
const { authenticate } = require("../modules/auth/middleware/middleware");
const { handler } = require("../modules/finances/invoiceController");
const service = require("../modules/notifications/service");
const router = express.Router();

router.get("/", authenticate, handler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ data: await service.list(req.user, req.tenant) });
}));

module.exports = router;
