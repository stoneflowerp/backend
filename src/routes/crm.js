const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../modules/auth/middleware/middleware');

// ===== USE SEUS CONTROLLERS =====
const crmController = require('../modules/crm/controller');        // Seu atual
const leadsController = require('../modules/leads/controller');    // Seu atual
const taskController = require('../modules/task/controller');      // Seu atual (se existir)

// ===== USE OS NOVOS CONTROLLERS =====
const activityController = require('../modules/activityController/controller');
const crmDashboardController = require('../modules/crmDashboard/controller');

// Middleware
// ===== LEADS (use seus controllers) =====
router.get('/leads', authenticate, crmController.listLeads);
router.get('/leads/:id', authenticate, crmController.getLeadById);
router.post('/leads', authenticate, crmController.createLead);
router.put('/leads/:id', authenticate, crmController.updateLead);

// ===== LEADS - IA =====
router.post('/ai/generate-message', authenticate, crmController.generateMessage);
router.post('/ai/score-lead', authenticate, crmController.scoreLead);
router.post('/ai/next-action', authenticate, crmController.suggestNextAction);
router.post('/ai/analyze-lead', authenticate, leadsController.analyzeLead);
router.post('/ai/suggest-proposal', authenticate, leadsController.suggestProposal);
router.post('/ai/optimize-followup', authenticate, leadsController.optimizeFollowUpSequence);
router.get('/ai/suggestions' ,authenticate, leadsController.getDailySuggestions);
router.get('/ai/tasks-today', authenticate, leadsController.getAITasksToday);

// ===== TASKS (use seus controllers) =====
router.get('/tasks', authenticate, taskController.getTasks);
router.get('/tasks/pending', authenticate, taskController.getPendingTasks);
router.get('/tasks/high-priority', authenticate, taskController.getHighPriorityTasks);
router.get('/tasks/:id', authenticate, taskController.getTaskById);
router.post('/tasks', authenticate, taskController.createTask);
router.put('/tasks/:id', authenticate, taskController.updateTask);
router.patch('/tasks/:id/complete', authenticate, taskController.completeTask);
router.delete('/tasks/:id', authenticate, taskController.deleteTask);

// ===== ACTIVITIES (NOVO) =====
router.get('/activities', authenticate, activityController.activityController.getActivities);
router.get('/activities/lead/:leadId', authenticate, activityController.activityController.getLeadActivities);
router.get('/activities/opportunity/:opportunityId', authenticate, activityController.activityController.getOpportunityActivities);
router.post('/activities', authenticate, activityController.activityController.createActivity);

// ===== DASHBOARD (NOVO) =====


module.exports = router;