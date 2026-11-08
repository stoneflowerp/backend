const express = require("express");
const router = express.Router();
const ctrl = require("../modules/auth/controller");
const ctrlTenant = require("../modules/auth/tenantController");
const { authenticate, authorize } = require("../modules/auth/middleware/middleware");

router.post("/register", authenticate, ctrl.register);
router.post("/registerTenant", authenticate, authorize("ADMIN"), ctrlTenant.createTenant);
router.post("/login", ctrl.login);
router.get("/me", authenticate, ctrl.getMe);
router.put(
  "/me",
  authenticate,
  require("../modules/auth/profileController").updateMe,
);

module.exports = router;
