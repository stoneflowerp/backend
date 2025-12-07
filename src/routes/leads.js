const express = require('express');
const router = express.Router();
const ctrl = require('../modules/leads/controller');
const { authenticate, authorize } = require('../modules/auth/middleware/middleware');

// ============ LEADS - CRUD ============

// GET /leads - Listar leads
router.get('/leads', 
  authenticate, 
  authorize(['ADMIN', 'SALES', 'TECHNICIAN']), 
  ctrl.listLeads
);

// GET /leads/:id - Detalhe do lead
router.get('/leads/:id', 
  authenticate, 
  authorize(['ADMIN', 'SALES', 'TECHNICIAN']), 
  ctrl.getLeadById
);

// POST /leads - Criar novo lead
router.post('/leads', 
  authenticate, 
  authorize(['ADMIN', 'SALES', 'TECHNICIAN']), 
  ctrl.createLead
);

// PUT /leads/:id - Atualizar lead
router.put('/leads/:id', 
  authenticate, 
  authorize(['ADMIN', 'SALES', 'TECHNICIAN']), 
  ctrl.updateLead
);

// ============ IA - FEATURES ============

// POST /ai/generate-message - Gerar mensagem com IA
router.post('/ai/generate-message', 
  authenticate, 
  authorize(['ADMIN', 'SALES', 'TECHNICIAN']), 
  ctrl.generateMessage
);

// POST /ai/score-lead - Calcular score do lead
router.post('/ai/score-lead', 
  authenticate, 
  authorize(['ADMIN', 'SALES', 'TECHNICIAN']), 
  ctrl.scoreLead
);

// POST /ai/next-action - Sugerir próxima ação
router.post('/ai/next-action', 
  authenticate, 
  authorize(['ADMIN', 'SALES', 'TECHNICIAN']), 
  ctrl.suggestNextAction
);

router.post('/ai/analyze-lead', 
  authenticate, 
  authorize(['ADMIN', 'SALES', 'TECHNICIAN']), 
  ctrl.analyzeLead
);

router.get('/ai/daily-suggestions', authenticate, ctrl.getDailySuggestions);
router.get('/ai/tasks-today', authenticate, ctrl.getAITasksToday);


module.exports = router;