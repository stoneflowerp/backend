const express = require('express');
const router = express.Router();
const subscriptionController = require('../modules/subscription/controller');
const { authenticate, authorize } = require('../modules/auth/middleware/middleware');

// ITEMS
router.post('/createPayment', subscriptionController.createPayment);
router.post('/webhook/asaas', subscriptionController.handleAsaasWebhook);

module.exports = router;