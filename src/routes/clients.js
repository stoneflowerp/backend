const express = require('express');
const router = express.Router();
const ctrl = require('../modules/clients/controller');
const { authenticate, authorize } = require('../modules/auth/middleware/middleware');

// Todas as operações agora são apenas para CLIENTES
router.get('/getAllClients', authenticate, ctrl.getAllClients); // Listar todos os clientes
router.get('/getClientById/:id', authenticate, ctrl.getClientById); // Buscar detalhes de um cliente
router.post('/createClient', authenticate, authorize(['ADMIN','TENANT_ADMIN','SALES','TECHNICIAN']), ctrl.createClient); // Criar cliente
router.put('/updateClient/:id', authenticate, authorize(['ADMIN','TENANT_ADMIN','SALES','TECHNICIAN']), ctrl.updateClient); // Atualizar cliente
router.delete('/deleteClient/:id', authenticate, authorize(['ADMIN','TENANT_ADMIN']), ctrl.deleteClient); // Remover cliente

module.exports = router;
