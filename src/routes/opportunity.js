const express = require('express');
const router = express.Router();
const { authenticate } = require('../modules/auth/middleware/middleware');
const opportunityController = require('../modules/opportunity/controller'); // ajuste o caminho se necessário

// Listar todas as oportunidades, com filtros opcionais
router.get('/', authenticate, opportunityController.getOpportunities);

// Obter detalhes de uma oportunidade específica
router.get('/:id', authenticate, opportunityController.getOpportunityById);

// Criar nova oportunidade
router.post('/', authenticate, opportunityController.createOpportunity);

// Atualizar uma oportunidade existente
router.put('/:id', authenticate, opportunityController.updateOpportunity);

// Mover oportunidade entre estágios
router.patch('/:id/stage', authenticate, opportunityController.updateOpportunityStage);

// Deletar uma oportunidade
router.delete('/:id', authenticate, opportunityController.deleteOpportunity);

// Obter pipeline (quantidade por estágio)
router.get('/pipeline', authenticate, opportunityController.getOpportunitiesPipeline);

// Obter previsão de receita
router.get('/forecast/revenue', authenticate, opportunityController.getForecastRevenue);

module.exports = router;
