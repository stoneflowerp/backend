const express = require('express');
const router = express.Router();
const ctrl = require('../modules/tenants/controller');

// ITEMS
router.post('/createTenant', ctrl.createTenant)
module.exports = router;
