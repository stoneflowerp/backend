const express = require("express");
const axios = require("axios");

const router = express.Router();

router.post("/create-payment", async (req, res) => {
  try {
    const { tenantId } = req.body;

    // buscar tenant
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId }
    });

    if (!tenant) {
      return res.status(404).json({
        error: "Tenant não encontrado"
      });
    }

    // criar cliente no Asaas
    const customerResponse = await axios.post(
      "https://sandbox.asaas.com/api/v3/customers",
      {
        name: tenant.companyName,
        email: tenant.companyEmail,
        mobilePhone: tenant.companyPhone,
        cpfCnpj: tenant.companyDocument,
      },
      {
        headers: {
          access_token: process.env.ASAAS_API_KEY,
        },
      }
    );

    const customerId = customerResponse.data.id;

    // criar cobrança PIX
    const paymentResponse = await axios.post(
      "https://sandbox.asaas.com/api/v3/payments",
      {
        customer: customerId,
        billingType: "PIX",
        value: 97,
        dueDate: new Date().toISOString().split("T")[0],
        description: "Mensalidade StoneFlow ERP",
      },
      {
        headers: {
          access_token: process.env.ASAAS_API_KEY,
        },
      }
    );

    return res.json(paymentResponse.data);

  } catch (error) {
    console.error(error.response?.data || error);

    return res.status(500).json({
      error: "Erro ao criar cobrança"
    });
  }
});

module.exports = router;