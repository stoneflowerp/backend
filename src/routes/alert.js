const express = require('express');
const router = express.Router();
const { authenticate } = require('../modules/auth/middleware/middleware');
const arController = require('../modules/accounts-receivable/controller');

router.get('/dashboard', authenticate, arController.getDashboard);
router.get('/aging-report', authenticate, arController.getAgingReport);
router.post('/:invoiceId/payment', authenticate, arController.recordPayment);

module.exports = router;