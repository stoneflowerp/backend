const express = require('express');
const router = express.Router();
const controller = require('../modules/systemSettings/controller');
const { authenticate } = require('../modules/auth/middleware/middleware');

router.get('/os-numbering', authenticate, controller.getOsNumberingSettings);
router.put('/os-numbering', authenticate, controller.updateOsNumberingSettings);

module.exports = router;