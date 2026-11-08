const express = require('express');
const router = express.Router();
const ctrl = require('../modules/panel/controller');
const { authenticate, authorize } = require('../modules/auth/middleware/middleware');

// Todas as operações agora são apenas para CLIENTES
router.post('/createTenant', authenticate, authorize('ADMIN'), ctrl.createTenant);
router.post('/createUserTenant', authenticate, authorize('ADMIN', 'TENANT_ADMIN'), ctrl.createUserTenant);

module.exports = router;
