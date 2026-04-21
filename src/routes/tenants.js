const express = require('express');
const router = express.Router();
const ctrl = require('../modules/tenants/controller');

// ITEMS
router.get('/', ctrl.listTenants);
router.post('/createTenant', ctrl.createTenant)
module.exports = router;
