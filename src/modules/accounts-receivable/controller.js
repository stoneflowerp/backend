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

    if (!amountPaid || amountPaid <= 0) {
      return res.status(400).json({ error: 'Valor inválido' });
    }

    const result = await arService.recordPayment(invoiceId, amountPaid, paymentMethod);
    res.json(result);
  } catch (err) {
    console.error('❌ Erro:', err);
    res.status(500).json({ error: err.message });
  }
};