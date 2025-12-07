const express = require('express');
const router = express.Router();
const controller = require('../modules/notes/controller');
const { authenticate, authorize } = require('../modules/auth/middleware/middleware');


router.get('/lead/:leadId', authenticate, controller.getNotesByLead);
router.post('/', authenticate, controller.createNote);

module.exports = router;
