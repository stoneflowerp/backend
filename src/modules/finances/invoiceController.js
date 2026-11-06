const service = require("./service");
const domain = require("./domain");
const handler = (fn) => async (req, res) => {
  try {
    if (!req.user?.tenantId)
      return res.status(401).json({ error: "Empresa não identificada" });
    await fn(req, res);
  } catch (error) {
    const known = {
      P2002: [409, "Já existe um registro com estes dados únicos"],
      P2025: [404, "Registro não encontrado"],
      P2003: [409, "Registro possui vínculos que impedem esta operação"],
      P2034: [409, "Operação concorrente. Atualize a página e tente novamente"],
    };
    const mapped = known[error.code];
    if (!error.status && !mapped) console.error(error);
    res
      .status(error.status || mapped?.[0] || 500)
      .json({
        error: error.status
          ? error.message
          : mapped?.[1] || "Erro ao processar operação",
      });
  }
};
exports.handler = handler;
exports.getInvoiceById = handler(async (req, res) =>
  res.json(await service.get(req.user.tenantId, req.params.id)),
);
exports.getInvoices = (req, res) => require("./pagedInvoices")(req, res);
exports.createInvoice = handler(async (req, res) =>
  res.status(201).json(await service.create(req.user.tenantId, req.body)),
);
exports.recordPayment = handler(async (req, res) =>
  res.json(
    await service.pay(req.user.tenantId, req.params.invoiceId, req.body),
  ),
);
exports.issueInvoice = handler(async (req, res) =>
  res.json(
    await service.transition(req.user.tenantId, req.params.id, "emitida"),
  ),
);
exports.cancelInvoice = handler(async (req, res) =>
  res.json(
    await service.transition(req.user.tenantId, req.params.id, "cancelada"),
  ),
);
exports.generatePixQrCode = handler(async (req, res) => {
  await service.get(req.user.tenantId, req.params.invoiceId);
  res.status(501).json({
    error:
      "Cobrança PIX indisponível: provedor real ainda não implementado. Registre apenas pagamentos efetivamente recebidos.",
  });
});
exports.emitNFe = handler(async (req, res) => {
  await service.get(req.user.tenantId, req.params.invoiceId);
  res.status(501).json({
    error:
      "Emissão fiscal indisponível: integração real ainda não implementada.",
  });
});
