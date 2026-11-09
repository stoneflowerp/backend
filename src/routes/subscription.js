const express = require('express');
const router = express.Router();
const subscriptionController = require('../modules/subscription/controller');
router.use((_req, res, next) => {
  if (process.env.NODE_ENV === 'production') return res.sendStatus(404);
  next();
});

router.post('/createPayment', subscriptionController.createPayment);
router.post('/webhook/abacate', subscriptionController.handleAbacateWebhook);

module.exports = router;
