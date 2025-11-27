const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// GET /orders/billing/summary
exports.getOrdersBillingSummary = async (req, res) => {
  try {
    // Se quiser filtrar por período (from/to) depois, dá para ler de req.query
    const [invoices, payments] = await Promise.all([
      prisma.orderInvoice.findMany(),
      prisma.orderPayment.findMany(),
    ]);

    const totalInvoiced = invoices.reduce((sum, i) => sum + i.amount, 0);
    const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
    const balance = totalInvoiced - totalPaid;

    return res.json({
      totalInvoiced,
      totalPaid,
      balance,
    });
  } catch (err) {
    console.error(err);
    return res
      .status(400)
      .json({ error: 'Erro ao obter resumo financeiro das OS.' });
  }
};
