const express = require('express');
const arController = require('../modules/accounts-receivable/controller');
const controller = require('../modules/finances/invoiceController.js');
const { authenticate } = require('../modules/auth/middleware/middleware');
const router = express.Router();

router.get('/ar/dashboard', authenticate, arController.getDashboard);
router.get('/invoices', authenticate, controller.getInvoices);
router.get('/invoices/:id', authenticate, controller.getInvoiceById);
router.post('/invoices', authenticate, controller.createInvoice);
router.post('/pix/:invoiceId/qrcode', authenticate, controller.generatePixQrCode);
router.post('/nfe/:invoiceId/emit', authenticate, controller.emitNFe);
router.post('/ar/:invoiceId/payment', authenticate, controller.recordPayment);

router.post('/invoices/:id/issue', authenticate, controller.issueInvoice);
router.post('/invoices/:id/cancel', authenticate, controller.cancelInvoice);
module.exports = router;