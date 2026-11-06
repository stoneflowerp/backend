// src/routes/orderServices.js
const express = require('express');
const router = express.Router();
const controller = require('../modules/orderServices/controller');
const controllerBilling = require('../modules/orderServices/billingController')
const { authenticate } = require('../modules/auth/middleware/middleware');

router.get('/getAllOrders', authenticate, controller.getAllOrders);
router.get('/getAllOrdersTypes', authenticate, controller.getOrdersTypes);
router.get('/getOrderTypeById/:id', authenticate, controller.getOrderTypeById)
router.put('/updateOrderType/:id', authenticate, controller.updateOrderType)
router.post('/createOrderType', authenticate, controller.createOrderType)
router.get('/summary', authenticate, controller.getOrdersSummary);  
router.get('/getOrderServiceById/:id', authenticate, controller.getOrderById);
router.post('/createOrder', authenticate, controller.createOrder);
router.put('/updateOrder/:id', authenticate, controller.updateOrder);
router.post("/finishOrder/:id", authenticate, controller.finishOrder);
router.delete('/deleteOrder/:id', authenticate, controller.deleteOrder);
router.get('/billing/summary', authenticate, controllerBilling.getOrdersBillingSummary);
router.post('/:id/location', authenticate, controller.checkInOrder); // NOVO
router.get('/:id/exportOs', authenticate, controller.emitirOS);

module.exports = router;
