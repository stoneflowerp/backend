const express = require('express');
const router = express.Router();
const controller = require('../modules/leads/controller');

router.get('/getAllLeads', controller.getAllLeads);
router.post('/createLead', controller.createLead);
router.put('/updateLead/:id', controller.updateLead);
router.delete('/deleteLead/:id', controller.deleteLead);
router.patch('/updateLead/:id/status', controller.updateStatus);

module.exports = router;
