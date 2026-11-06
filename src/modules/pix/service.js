const unavailable = async () => {
  const error = new Error("Integração PIX real ainda não implementada");
  error.status = 501;
  throw error;
};
module.exports = {
  generatePixQrCode: unavailable,
  generateViaItau: unavailable,
  generateViaAsaas: unavailable,
  validatePixPayment: unavailable,
  checkPixStatus: unavailable,
};
