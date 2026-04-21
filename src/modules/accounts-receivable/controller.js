const arService = require('./service');

exports.getDashboard = async (req, res) => {
  try {
    const dashboard = await arService.getARDashboard();
    res.json(dashboard);
  } catch (err) {
    console.error('❌ Erro:', err);
    res.status(500).json({ error: err.message });
  }
};

exports.getAgingReport = async (req, res) => {
  try {
    const aging = await arService.getAgingReport();
    res.json(aging);
  } catch (err) {
    console.error('❌ Erro:', err);
    res.status(500).json({ error: err.message });
  }
};

exports.recordPayment = async (req, res) => {
  try {
    const { invoiceId } = req.params;
    const { amountPaid, paymentMethod } = req.body;

    const id = Number(invoiceId);
    const amount = Number(amountPaid);

    if (isNaN(id)) {
      return res.status(400).json({ error: 'ID inválido' });
    }

    if (isNaN(amount) || amount <= 0) {
      return res.status(400).json({ error: 'Valor inválido' });
    }

    const result = await arService.recordPayment(
      id,
      amount,
      paymentMethod
    );

    res.json(result);
  } catch (err) {
    console.error('❌ Erro:', err);
    res.status(500).json({ error: err.message });
  }
};