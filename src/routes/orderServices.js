// src/routes/orderServices.js
const express = require('express');
const router = express.Router();
const controller = require('../modules/orderServices/controller');
const { authenticate } = require('../modules/auth/middleware/middleware');

router.get('/getAllOrders', authenticate, controller.getAllOrders);
router.get('/getOrdersTypes', authenticate, controller.getOrdersTypes);
router.get('/getOrderById/:id', authenticate, controller.getOrderById);
router.post('/createOrder', authenticate, controller.createOrder);
router.put('/updateOrder/:id', authenticate, controller.updateOrder);
// router.post("/finishOrder/:id", authenticate, controller);
router.delete('/deleteOrder/:id', authenticate, controller.deleteOrder);

module.exports = router;
