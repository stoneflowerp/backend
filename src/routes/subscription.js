const express = require('express');
const router = express.Router();
const subscriptionController = require('../modules/subscription/controller');
const { authenticate, authorize } = require('../modules/auth/middleware/middleware');

router.post('/createPayment', subscriptionController.createPayment);
router.post('/webhook/abacate', subscriptionController.handleAbacateWebhook);

module.exports = router;