const express = require("express");
const router = express.Router();
const ctrl = require("../modules/auth/controller");
const ctrlTenant = require("../modules/auth/tenantController");
const { authenticate } = require("../modules/auth/middleware/middleware");
const { requirePlatformAdmin } = require("../modules/platformAdmin/policy");

router.post("/register", authenticate, ctrl.register);
router.post("/registerTenant", authenticate, requirePlatformAdmin, ctrlTenant.createTenant);
router.post("/login", ctrl.login);
router.get("/me", authenticate, ctrl.getMe);
router.put(
  "/me",
  authenticate,
  require("../modules/auth/profileController").updateMe,
);

module.exports = router;
