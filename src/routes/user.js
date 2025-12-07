const express = require('express');
const router = express.Router();
const ctrl = require('../modules/users/controller');
const { authenticate, authorize } = require('../modules/auth/middleware/middleware');

router.post('/createUser', authenticate, authorize(['ADMIN']), ctrl.createUser);
router.get('/getAllUsers', authenticate, authorize(['ADMIN']), ctrl.getAllUsers);
router.get('/getUserByid/:id', authenticate, authorize(['ADMIN']), ctrl.getUserById);
router.get('/technicians', authenticate, authorize(['ADMIN']), ctrl.getTechnicians);
router.put('/updateUser/:id', authenticate, authorize(['ADMIN']), ctrl.updateUser);
router.delete('/deleteUser/:id', authenticate, authorize(['ADMIN']), ctrl.deleteUser);

//Comissoes
router.put('/comission/:id/comission', authenticate, authorize(['ADMIN']), ctrl.updateTechnicianCommission);
router.get('/comission/technicians/:id/summary', authenticate, authorize(['ADMIN']), ctrl.getTechnicianCommissionSummary);
router.post('/comission/:id/payments', authenticate, authorize(['ADMIN']), ctrl.createCommissionPayment);
router.get('/comission/:id/payments', authenticate, authorize(['ADMIN']), ctrl.listCommissionPayments);

//Reports
router.get('/comission/technicians/:id/report', authenticate, authorize(['ADMIN']), ctrl.getTechnicianCommissionReport);
router.get('/comission/technicians/:id/report/pdf', authenticate, authorize(['ADMIN']), ctrl.getTechnicianCommissionReportPDF);

module.exports = router;
