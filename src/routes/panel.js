const express = require('express');
const router = express.Router();
const ctrl = require('../modules/panel/controller');
const { authenticate, authorize } = require('../modules/auth/middleware/middleware');
const { requirePlatformAdmin } = require('../modules/platformAdmin/policy');

// Todas as operações agora são apenas para CLIENTES
router.post('/createTenant', authenticate, requirePlatformAdmin, ctrl.createTenant);
router.post('/createUserTenant', authenticate, authorize('ADMIN', 'TENANT_ADMIN'), ctrl.createUserTenant);

module.exports = router;
