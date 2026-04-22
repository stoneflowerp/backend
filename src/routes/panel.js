const express = require('express');
const router = express.Router();
const ctrl = require('../modules/panel/controller');
const { authenticate, authorize } = require('../modules/auth/middleware/middleware');

// Todas as operações agora são apenas para CLIENTES
router.post('/createTenant', authenticate, ctrl.createTenant); // Listar todos os clientes
router.post('/createUserTenant', authenticate, ctrl.createUserTenant); // Listar todos os clientes

module.exports = router;
