const express = require('express');
const router = express.Router();
const ctrl = require('../modules/users/controller');
const { authenticate, authorize } = require('../modules/auth/middleware/middleware');

router.post('/createUser', authenticate, authorize(['ADMIN','TENANT_ADMIN']), ctrl.createUser);
router.get('/getAllUsers', authenticate, authorize(['ADMIN','TENANT_ADMIN']), ctrl.getAllUsers);
router.get('/getUserByid/:id', authenticate, authorize(['ADMIN','TENANT_ADMIN']), ctrl.getUserById);
router.get('/technicians', authenticate, ctrl.getTechnicians);
router.put('/updateUser/:id', authenticate, authorize(['ADMIN','TENANT_ADMIN']), ctrl.updateUser);
router.delete('/deleteUser/:id', authenticate, authorize(['ADMIN','TENANT_ADMIN']), ctrl.deleteUser);

//Comissoes
router.put('/comission/:id/comission', authenticate, authorize(['ADMIN','TENANT_ADMIN']), ctrl.updateTechnicianCommission);
router.get('/comission/technicians/:id/summary', authenticate, authorize(['ADMIN','TENANT_ADMIN']), ctrl.getTechnicianCommissionSummary);
router.post('/comission/:id/payments', authenticate, authorize(['ADMIN','TENANT_ADMIN']), ctrl.createCommissionPayment);
router.get('/comission/:id/payments', authenticate, authorize(['ADMIN','TENANT_ADMIN']), ctrl.listCommissionPayments);

//Reports
router.get('/comission/technicians/:id/report', authenticate, authorize(['ADMIN','TENANT_ADMIN']), ctrl.getTechnicianCommissionReport);
router.get('/comission/technicians/:id/report/pdf', authenticate, authorize(['ADMIN','TENANT_ADMIN']), ctrl.getTechnicianCommissionReportPDF);

module.exports = router;
