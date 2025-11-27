const express = require('express');
const router = express.Router();
const ctrl = require('../modules/orderBilling/controller');
const { authenticate, authorize } = require('../modules/auth/middleware/middleware');


router.get('/:id/billing', authenticate, ctrl.getOrderBilling);
router.post('/:id/invoices', authenticate, ctrl.createOrderInvoice);
router.post('/:id/payments', authenticate, ctrl.createOrderPayment);

module.exports = router;