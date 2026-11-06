const service = require("./service");
const finance = require("../finances/invoiceController");
exports.getDashboard = finance.handler(async (req, res) =>
  res.json(await service.getARDashboard(req.user.tenantId)),
);
exports.getAgingReport = finance.handler(async (req, res) =>
  res.json(await service.getAgingReport(req.user.tenantId)),
);
exports.recordPayment = finance.recordPayment;
