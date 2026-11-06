const express = require('express');
const router = express.Router();
const ctrl = require('../modules/equipment/controller');
const { authenticate, authorize } = require('../modules/auth/middleware/middleware');

router.post('/createEquipment', authenticate, authorize(['ADMIN','TENANT_ADMIN']), ctrl.createDevice);
router.get('/getAllEquipments', authenticate, ctrl.getAllEquipments);
router.get('/getEquipmentById/:id', authenticate, ctrl.getEquipmentById);
router.get('/getEquipmentsByClientId', authenticate, ctrl.getEquipmentsByClient);
router.put('/updateEquipment/:id', authenticate, authorize(['ADMIN','TENANT_ADMIN']), ctrl.updateEquipment);
router.delete('/deleteEquipment/:id', authenticate, authorize(['ADMIN','TENANT_ADMIN']), ctrl.deleteEquipment);

module.exports = router;
