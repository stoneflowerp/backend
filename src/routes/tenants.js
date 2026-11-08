const express = require('express');
const router = express.Router();
const ctrl = require('../modules/tenants/controller');

// ITEMS
router.post('/createTenant', (req, res, next) => {
  if (process.env.NODE_ENV === 'production') return res.sendStatus(404);
  next();
}, ctrl.createTenant);
module.exports = router;
