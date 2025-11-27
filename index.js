const express = require('express');
require('dotenv').config();
const app = express();

const cors = require('cors');

app.use(cors({
  origin: '*',
  credentials: true
}));

app.get('/health', (req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

app.use(express.json());
app.use('/clients', require('./src/routes/clients'));
app.use('/orders', require('./src/routes/orderServices'));
app.use('/leads', require('./src/routes/leads'));
app.use('/notes', require('./src/routes/notes'));
app.use('/auth', require('./src/routes/auth'))
app.use('/user', require('./src/routes/user'))
app.use('/equipments', require('./src/routes/equipment'));
app.use('/stock', require('./src/routes/stock'));
app.use('/settings', require('./src/routes/settings'));
app.use('/orderBilling', require('./src/routes/orderBilling'));

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Server on ${PORT}`));
