const express = require('express');
const router = express.Router();
const ctrl = require('../modules/tenants/controller');
const { authenticate } = require('../modules/auth/middleware/middleware');
const { requirePlatformAdmin } = require('../modules/platformAdmin/policy');

// ITEMS
router.post('/createTenant', (req, res, next) => {
  if (process.env.NODE_ENV === 'production') return res.sendStatus(404);
  next();
}, authenticate, requirePlatformAdmin, ctrl.createTenant);
module.exports = router;
