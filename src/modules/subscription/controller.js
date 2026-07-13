const { PrismaClient } = require('@prisma/client');
const axios = require('axios');

const prisma = new PrismaClient();

const ABACATE_URL = 'https://api.abacatepay.com/v1';

exports.createPayment = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId || req.body?.tenantId;

    if (!tenantId) {
      return res.status(400).json({
        error: 'Tenant não encontrado'
      });
    }

    const tenant = await prisma.tenant.findUnique({
      where: {
        id: Number(tenantId)
      }
    });

    if (!tenant) {
      return res.status(404).json({
        error: 'Tenant não encontrado'
      });
    }

    const cpfCnpj = tenant.companyDocument.replace(/\D/g, '');

    const response = await axios.post(
      `${ABACATE_URL}/billing/create`,
      {
        amount: Number(tenant.monthlyPrice || 120) * 100, // centavos

        description: 'Mensalidade StoneFlow ERP',

        externalId: String(tenant.id),

        customer: {
          name: tenant.companyName,
          cellphone: tenant.companyPhone,
          email: tenant.companyEmail,
          taxId: cpfCnpj
        }
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.ABACATEPAY_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );

    return res.json(response.data);

  } catch (err) {
    console.log(err.response?.data || err);

    return res.status(500).json({
      error: 'Erro ao criar cobrança'
    });
  }
};

exports.handleAbacateWebhook = async (req, res) => {
  try {

    const { event, data } = req.body;

    if (event !== 'billing.paid') {
      return res.sendStatus(200);
    }

    const tenantId = Number(data.externalId);

    if (!tenantId) {
      return res.sendStatus(200);
    }

    const currentPeriodEnd = new Date();
    currentPeriodEnd.setDate(currentPeriodEnd.getDate() + 30);

    await prisma.tenant.update({
      where: {
        id: tenantId
      },
      data: {
        isActive: true,
        lastPaymentAt: new Date(),
        currentPeriodEnd
      }
    });

    console.log("Tenant ativado:", tenantId);
            console.log("Evento:", event);
        console.log("Dados:", data);


    return res.sendStatus(200);

  } catch (err) {
    console.error(err);

    return res.sendStatus(200);
  }
};