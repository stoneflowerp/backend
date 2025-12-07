// src/routes/orderServices.js
const express = require('express');
const router = express.Router();
const controller = require('../modules/orderServices/controller');
const ctrl = require('../modules/services/controller')
const { authenticate } = require('../modules/auth/middleware/middleware');

router.get('/getAllServices', authenticate, ctrl.getAllServices);
router.get('/getServiceById/:id', authenticate, ctrl.getServiceById);
router.put('/updateService/:id', authenticate, ctrl.updateService);
router.post('/createService', authenticate, ctrl.createService);


module.exports = router;
