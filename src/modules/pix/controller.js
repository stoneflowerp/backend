const finance = require("../finances/invoiceController");
exports.generatePixQrCode = finance.generatePixQrCode;
exports.checkPixStatus = finance.generatePixQrCode;
exports.recordPixPayment = finance.handler(async (req, res) =>
  res.json(
    await require("../finances/service").pay(
      req.user.tenantId,
      req.params.invoiceId,
      { ...req.body, paymentMethod: "PIX" },
    ),
  ),
);
