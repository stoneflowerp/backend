const { PrismaClient } = require('@prisma/client');
const axios = require('axios');

const prisma = new PrismaClient();

const ASAAS_BASE_URL =
  process.env.ASAAS_BASE_URL || 'https://sandbox.asaas.com/api/v3';

exports.createPayment = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId || req.body?.tenantId;
    
    if (!tenantId) {
      return res.status(400).json({
        error: 'TenantId não encontrado'
      });
    }

    const tenant = await prisma.tenant.findUnique({
      where: { id: Number(tenantId) }
    });
    const cpfCnpj = tenant.companyDocument.replace(/\D/g, '');
    console.log(tenant, 'tenant')
    if (!tenant) {
      return res.status(404).json({
        error: 'Tenant não encontrado'
      });
    }

    if (!tenant.companyDocument) {
      return res.status(400).json({
        error: 'CNPJ/CPF do tenant não informado'
      });
    }

    const headers = {
      access_token: process.env.ASAAS_API_KEY,
      'Content-Type': 'application/json'
    };

    const customerResponse = await axios.post(
      `${ASAAS_BASE_URL}/customers`,
      {
        name: tenant.companyName,
        email: tenant.companyEmail,
        mobilePhone: tenant.companyPhone,
        cpfCnpj: cpfCnpj,
      },
      { headers }
    );

    const customerId = customerResponse.data.id;

    const dueDate = new Date().toISOString().split('T')[0];

    const paymentResponse = await axios.post(
      `${ASAAS_BASE_URL}/payments`,
      {
        customer: customerId,
        billingType: 'PIX',
        value: Number(tenant.monthlyPrice || 120),
        dueDate,
        description: 'Mensalidade StoneFlow ERP',
        externalReference: String(tenant.id),
      },
      { headers }
    );

    return res.status(201).json(paymentResponse.data);

  } catch (err) {
    console.error('Erro ao criar cobrança Asaas:', err.response?.data || err);

    return res.status(500).json({
      error: 'Erro ao criar cobrança'
    });
  }
};

exports.handleAsaasWebhook = async (req, res) => {
  try {
    console.log('HEADERS ASAAS:', req.headers);
    console.log('BODY ASAAS RAW:', req.body);

    let payload = req.body;

    // Asaas pode enviar:
    // data={...}
    if (req.body?.data) {
      payload = JSON.parse(req.body.data);
    }

    const { event, payment } = payload || {};

    console.log('EVENT:', event);
    console.log('PAYMENT:', payment);

    if (!event || !payment) {
      return res.status(400).json({
        error: 'Payload inválido',
        body: payload
      });
    }

    if (
      event === 'PAYMENT_CONFIRMED' ||
      event === 'PAYMENT_RECEIVED'
    ) {

      const tenantId = Number(payment.externalReference);

      if (!tenantId) {
        return res.status(400).json({
          error: 'externalReference ausente'
        });
      }

      console.log('Liberando tenant:', tenantId);

      const currentPeriodEnd = new Date();

      currentPeriodEnd.setDate(
        currentPeriodEnd.getDate() + 30
      );

      await prisma.tenant.update({
        where: {
          id: tenantId
        },
        data: {
          isActive: true,
          currentPeriodEnd
        }
      });

      console.log('Tenant liberado com sucesso');
    }

    return res.status(200).json({
      received: true
    });

  } catch (err) {
    console.error('Erro webhook Asaas:', err);

    return res.status(500).json({
      error: 'Erro webhook'
    });
  }
};