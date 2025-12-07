const axios = require('axios');

class NFeService {
  constructor() {
    this.provider = process.env.NFE_PROVIDER;
    this.env = process.env.NFE_ENV;
    this.apiKey = process.env.NFE_API_KEY;
  }

  async emitInvoice(invoiceData) {
    console.log('📄 [NFe] Emitindo fatura...', invoiceData);
    
    try {
      if (this.provider === 'ASAAS') {
        return this.emitViaAsaas(invoiceData);
      } else if (this.provider === 'SEFAZ') {
        return this.emitViaSefaz(invoiceData);
      }
    } catch (err) {
      console.error('❌ [NFe] Erro ao emitir:', err.message);
      throw err;
    }
  }

  async emitViaAsaas(invoiceData) {
    const nfeNumber = Math.floor(Math.random() * 1000000);
    const nfeKey = this.generateNfeKey();
    
    return {
      success: true,
      nfeNumber: String(nfeNumber).padStart(8, '0'),
      nfeKey,
      nfeStatus: 'autorizado',
      danfeUrl: `https://mock-danfe.com/danfe_${nfeNumber}.pdf`,
      nfeXml: `<mock>xml_${nfeNumber}</mock>`,
      message: '✅ NFe emitida com sucesso (MOCK)',
    };
  }

  async emitViaSefaz(invoiceData) {
    const nfeNumber = Math.floor(Math.random() * 1000000);
    const nfeKey = this.generateNfeKey();
    
    return {
      success: true,
      nfeNumber: String(nfeNumber).padStart(8, '0'),
      nfeKey,
      nfeStatus: 'autorizado',
      danfeUrl: `https://mock-danfe.com/danfe_${nfeNumber}.pdf`,
      nfeXml: `<mock>xml_${nfeNumber}</mock>`,
      message: '✅ NFe autorizada pela SEFAZ (MOCK)',
    };
  }

  generateNfeKey() {
    const state = '35'; // SP
    const year = new Date().getFullYear().toString().slice(2);
    const month = String(new Date().getMonth() + 1).padStart(2, '0');
    const cnpj = '12345678000190';
    const type = '55'; // NF-e
    const series = Math.floor(Math.random() * 999).toString().padStart(3, '0');
    const number = Math.floor(Math.random() * 999999).toString().padStart(6, '0');
    const random = Math.floor(Math.random() * 99999).toString().padStart(5, '0');
    
    return `${state}${year}${month}${cnpj}${type}${series}${number}${random}`;
  }

  async cancelInvoice(nfeKey) {
    console.log('❌ [NFe] Cancelando NFe:', nfeKey);
    
    return {
      success: true,
      nfeKey,
      status: 'cancelada',
      message: '✅ NFe cancelada com sucesso (MOCK)',
    };
  }

  async getInvoiceStatus(nfeKey) {
    console.log('🔍 [NFe] Consultando status:', nfeKey);
    
    const statuses = ['autorizado', 'pendente', 'erro'];
    const randomStatus = statuses[Math.floor(Math.random() * statuses.length)];
    
    return {
      nfeKey,
      status: randomStatus,
      lastCheck: new Date(),
    };
  }
}

module.exports = new NFeService();