const express = require('express');
const router = express.Router();
const ctrl = require('../modules/tenants/controller');

// ITEMS
router.get('/', ctrl.listTenants);

module.exports = router;
