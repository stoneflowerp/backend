const express = require('express');
const router = express.Router();
const { authenticate } = require('../modules/auth/middleware/middleware');
const controller = require('../modules/finances/controller');

// GERAR INVOICE DE UMA OS
router.post('/generate/:orderId', authenticate, controller.generateInvoice);

// BUSCAR INVOICE POR OS
router.get('/order/:orderId', authenticate, controller.getInvoiceByOrder);

// GERAR PDF DA INVOICE
router.post('/:invoiceId/pdf', authenticate, controller.generatePdfInvoice);

// REGISTRAR PAGAMENTO
router.put('/:invoiceId/payment', authenticate, controller.registerPayment);

router.get('/getAllInvoices', authenticate, controller.getAllInvoices)

module.exports = router;
