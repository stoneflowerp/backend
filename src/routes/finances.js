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

router.get('/reconciliation', authenticate, require('../modules/finances/invoiceController').handler(async(req,res)=>{
 const db=require('../modules/finances/service').db, tenantId=req.user.tenantId;
 const [invoices,oldInvoices,oldPayments]=await Promise.all([
 db.invoice.findMany({where:{tenantId,orderService:{tenantId}},include:{payments:true}}),
 db.orderInvoice.findMany({where:{order:{tenantId}}}),db.orderPayment.findMany({where:{order:{tenantId}}})]);
 res.json(require('../modules/finances/reconciliation').audit(invoices,oldInvoices,oldPayments));
}));
module.exports = router;
