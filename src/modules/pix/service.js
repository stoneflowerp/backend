const QRCode = require('qrcode');

class PixService {
  constructor() {
    this.provider = process.env.PIX_PROVIDER; // ITAU, ASAAS
    this.apiKey = process.env.PIX_API_KEY;
  }

  async generatePixQrCode(invoiceData) {
    console.log('💳 [PIX] Gerando QR Code...', invoiceData);
    
    try {
      if (this.provider === 'ITAU') {
        return this.generateViaItau(invoiceData);
      } else if (this.provider === 'ASAAS') {
        return this.generateViaAsaas(invoiceData);
      }
    } catch (err) {
      console.error('❌ [PIX] Erro ao gerar QR Code:', err.message);
      throw err;
    }
  }

  async generateViaItau(invoiceData) {
    // MOCK - Gera QR Code mock
    const pixCopyPaste = `00020126360014BR.GOV.BCB.PIX...`;
    const qrCodeData = await QRCode.toDataURL(pixCopyPaste);
    
    return {
      success: true,
      pixQrCode: qrCodeData, // base64 da imagem
      pixUrl: `https://mock-pix.com/${invoiceData.id}`,
      pixCopyPaste,
      expiresIn: 3600, // 1 hora
      message: '✅ PIX gerado com sucesso (MOCK)',
    };
  }

  async generateViaAsaas(invoiceData) {
    // MOCK - Simula resposta da Asaas
    const pixCopyPaste = `00020126360014BR.GOV.BCB.PIX...`;
    const qrCodeData = await QRCode.toDataURL(pixCopyPaste);
    
    return {
      success: true,
      pixQrCode: qrCodeData,
      pixUrl: `https://mock-pix.com/${invoiceData.id}`,
      pixCopyPaste,
      expiresIn: 3600,
      message: '✅ PIX dinâmico gerado via Asaas (MOCK)',
    };
  }

  async validatePixPayment(pixKey) {
    console.log('✅ [PIX] Validando pagamento:', pixKey);
    
    // Mock: simula confirmação de pagamento
    return {
      success: true,
      pixKey,
      status: 'pago',
      paidAmount: 100.00,
      paidAt: new Date(),
      message: '✅ Pagamento validado (MOCK)',
    };
  }

  async checkPixStatus(pixUrl) {
    console.log('🔍 [PIX] Consultando status do PIX:', pixUrl);
    
    // Mock: retorna status aleatório
    const statuses = ['pendente', 'pago'];
    const randomStatus = statuses[Math.floor(Math.random() * statuses.length)];
    
    return {
      pixUrl,
      status: randomStatus,
      lastCheck: new Date(),
    };
  }
}

module.exports = new PixService();