const { handler } = require("../finances/invoiceController");
exports.getOperations = handler(async (req, res) =>
  res.json(await require("./service").get(req.user)),
);
