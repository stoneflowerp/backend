const express = require('express');
const router = express.Router();
const { authenticate } = require('../modules/auth/middleware/middleware');
const nfeController = require('../modules/nfe/controller');

router.post('/:invoiceId/emit', authenticate, nfeController.emitInvoice);
router.post('/:invoiceId/cancel', authenticate, nfeController.cancelInvoice);
router.get('/:invoiceId/status', authenticate, nfeController.getInvoiceStatus);

module.exports = router;