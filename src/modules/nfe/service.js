const unavailable = async () => {
  const error = new Error("Integração NFE real ainda não implementada");
  error.status = 501;
  throw error;
};
module.exports = {
  emitInvoice: unavailable,
  emitViaAsaas: unavailable,
  emitViaSefaz: unavailable,
  cancelInvoice: unavailable,
  getInvoiceStatus: unavailable,
};
