const express = require('express');
const router = express.Router();
const ctrl = require('../modules/users/controller');
const { authenticate, authorize } = require('../modules/auth/middleware/middleware');

router.post('/createUser', authenticate, authorize(['ADMIN']), ctrl.createUser);
router.get('/getAllUsers', authenticate, authorize(['ADMIN']), ctrl.getAllUsers);
router.get('/getUserByid/:id', authenticate, ctrl.getUserById);
router.get('/technicians', authenticate, ctrl.getTechnicians);
router.put('/updateUser/:id', authenticate, authorize(['ADMIN']), ctrl.updateUser);
router.delete('/deletUser/:id', authenticate, authorize(['ADMIN']), ctrl.deleteUser);

//Comissoes
router.put('/:id/commission', authenticate, authorize(['ADMIN']), ctrl.updateTechnicianCommission);
router.get('/:id/summary', authenticate, authorize(['ADMIN']), ctrl.getTechnicianCommissionSummary);
router.post('/:id/payments', authenticate, authorize(['ADMIN']), ctrl.createCommissionPayment);
router.get('/:id/payments', authenticate, authorize(['ADMIN']), ctrl.listCommissionPayments);

module.exports = router;
