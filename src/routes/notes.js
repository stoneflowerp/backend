const express = require('express');
const router = express.Router();
const controller = require('../modules/notes/controller');

router.get('/lead/:leadId', controller.getNotesByLead);
router.post('/', controller.createNote);

module.exports = router;
