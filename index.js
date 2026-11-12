const express = require('express');
require('dotenv').config();
const app = express();
if (process.env.QUOTE_TRUST_PROXY) app.set("trust proxy", process.env.QUOTE_TRUST_PROXY);
const { PrismaClient } = require('@prisma/client');
const cors = require('cors');
const prisma = new PrismaClient();

app.use(cors({
  origin: '*',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
}));
app.use(express.json({ verify(req, _res, buffer) {
  if (req.path.toLowerCase().replace(/\/$/, "") === "/webhooks/abacatepay") req.abacateRawBody = buffer;
} }));
app.use(express.urlencoded({ extended: true }));
app.get('/health', (req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

if (process.env.NODE_ENV !== 'production') {
  app.get('/debug/db', async (req, res) => {
    const t0 = Date.now();
    try {
      const user = await prisma.user.findFirst({
        select: { id: true },
      });
      const t1 = Date.now();
      res.json({ ms: t1 - t0, userId: user?.id || null });
    } catch (e) {
      const t1 = Date.now();
      res.status(500).json({ ms: t1 - t0, error: String(e) });
    }
  });

  app.post('/debug/bcrypt', async (req, res) => {
    const bcrypt = require('bcrypt');
    const { password, hash } = req.body;
    const t0 = Date.now();
    const ok = await bcrypt.compare(password, hash);
    const t1 = Date.now();
    res.json({ ok, ms: t1 - t0 });
  });
}

app.use('/clients', require('./src/routes/clients'));
app.use('/orders', require('./src/routes/orderServices'));
const quotes = require('./src/routes/quotes');
app.use('/quotes', quotes.router);
app.use('/public/quotes', quotes.publicRouter);
app.use('/leads', require('./src/routes/leads'));
app.use('/notes', require('./src/routes/notes'));
app.use('/auth', require('./src/routes/auth'))
app.use('/user', require('./src/routes/user'))
app.use('/equipments', require('./src/routes/equipment'));
app.use('/stock', require('./src/routes/stock'));
app.use('/settings', require('./src/routes/settings'));
app.use('/orderBilling', require('./src/routes/orderBilling'));
app.use('/services', require('./src/routes/services'));
app.use('/expenses', require('./src/routes/expenses'));
app.use('/finances', require('./src/routes/finances'));
app.use('/nfe', require('./src/routes/nfe'));
app.use('/nfse', require('./src/routes/nfse'));
app.use('/pix', require('./src/routes/pix'));
app.use('/ar', require('./src/routes/ar'));
app.use('/invoices', require('./src/routes/invoices'));
app.use('/crm', require('./src/routes/crm'));
app.use('/task', require('./src/routes/task'));
app.use('/leads', require('./src/routes/leads'));
app.use('/opportunity', require('./src/routes/opportunity'));
app.use('/dashboard', require('./src/routes/dashboard'));
app.use('/notifications', require('./src/routes/notifications'));
app.use('/cnpj', require('./src/modules/clients/fetchClients'));
app.use('/tenants', require('./src/routes/tenants'));
app.use('/panel', require('./src/routes/panel'));
app.use('/platform-admin', require('./src/routes/platformAdmin'));
app.use('/subscription', require('./src/routes/subscription'));
app.use(require('./src/modules/monthlyPayment/controller'));
app.use(require('./src/modules/abacatePay/routes'));

const PORT = process.env.PORT || 4000;
app.listen(PORT,"0.0.0.0", () => console.log(`Server on ${PORT}`));
let expirationRunning = false;
async function expireQuotes() {
  if (expirationRunning) return;
  expirationRunning = true;
  try {
    await quotes.expireDue();
  } catch (error) {
    console.error("Falha ao expirar orçamentos", error.message);
  } finally {
    expirationRunning = false;
  }
}
void expireQuotes();
setInterval(expireQuotes, 60000).unref();
