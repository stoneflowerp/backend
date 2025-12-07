const express = require('express');
const router = express.Router();
const { authenticate } = require('../modules/auth/middleware/middleware');
const pixController = require('../modules/pix/controller');

router.post('/:invoiceId/qrcode', authenticate, pixController.generatePixQrCode);
router.get('/:invoiceId/status', authenticate, pixController.checkPixStatus);
router.post('/:invoiceId/payment', authenticate, pixController.recordPixPayment);

module.exports = router;