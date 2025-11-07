const express = require('express');
const router = express.Router();
const ctrl = require('../modules/auth/controller');
const { authenticate } = require('../modules/auth/middleware/middleware');

router.post('/register', authenticate, ctrl.register);
router.post('/login', ctrl.login);
router.get('/me', authenticate, ctrl.getMe);

module.exports = router;
