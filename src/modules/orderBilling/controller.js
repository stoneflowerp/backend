const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// GET /orders/:id/billing
exports.getOrderBilling = async (req, res) => {
  try {
    const orderId = Number(req.params.id);

    const [order, invoices, payments] = await Promise.all([
      prisma.orderService.findUnique({ where: { id: orderId } }),
      prisma.orderInvoice.findMany({
        where: { orderId },
        orderBy: { issueDate: 'asc' },
      }),
      prisma.orderPayment.findMany({
        where: { orderId },
        orderBy: { paidAt: 'asc' },
      }),
    ]);

    if (!order) {
      return res.status(404).json({ error: 'OS não encontrada.' });
    }

    const totalInvoiced = invoices.reduce((s, i) => s + i.amount, 0);
    const totalPaid = payments.reduce((s, p) => s + p.amount, 0);
    const balance = totalInvoiced - totalPaid;

    return res.json({
      order: {
        id: order.id,
        number: order.number,
        billingValue: order.billingValue,
      },
      invoices,
      payments,
      totals: { totalInvoiced, totalPaid, balance },
    });
  } catch (e) {
    console.error(e);
    return res.status(400).json({ error: 'Erro ao buscar financeiro da OS.' });
  }
};

// POST /orders/:id/invoices
exports.createOrderInvoice = async (req, res) => {
  try {
    const orderId = Number(req.params.id);
    const { amount, issueDate, hasNf, nfNumber, nfType, notes } = req.body;

    if (!amount) {
      return res
        .status(400)
        .json({ error: 'Informe o valor do faturamento.' });
    }

    const invoice = await prisma.orderInvoice.create({
      data: {
        orderId,
        amount: Number(amount),
        issueDate: issueDate ? new Date(issueDate) : new Date(),
        hasNf: !!hasNf,
        nfNumber: nfNumber || null,
        nfType: nfType || null,
        notes: notes || null,
      },
    });

    return res.json(invoice);
  } catch (e) {
    console.error(e);
    return res.status(400).json({ error: 'Erro ao lançar faturamento.' });
  }
};

// POST /orders/:id/payments
exports.createOrderPayment = async (req, res) => {
  try {
    const orderId = Number(req.params.id);
    const { amount, paidAt, method, notes } = req.body;

    if (!amount) {
      return res
        .status(400)
        .json({ error: 'Informe o valor do recebimento.' });
    }

    const payment = await prisma.orderPayment.create({
      data: {
        orderId,
        amount: Number(amount),
        paidAt: paidAt ? new Date(paidAt) : new Date(),
        method: method || null,
        notes: notes || null,
      },
    });

    return res.json(payment);
  } catch (e) {
    console.error(e);
    return res.status(400).json({ error: 'Erro ao registrar recebimento.' });
  }
};
