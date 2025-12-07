const express = require('express');
const router = express.Router();
const { scoreLeadWithAI } = require('../../services/leadScoring');
const prisma = require('../../utils/prisma');

// POST /api/crm/leads/ai/score
router.post('/ai/score', async (req, res) => {
  try {
    const { leadId, company, email, phone, segmento, origem, ticketPotencial } = req.body;

    let lead = null;

    // Se leadId fornecido, busca o lead
    if (leadId) {
      lead = await prisma.lead.findUnique({
        where: { id: parseInt(leadId) },
        include: { client: true }
      });
      
      if (!lead) {
        return res.status(404).json({ error: 'Lead não encontrado' });
      }
    }

    // Prepara dados para IA
    const leadData = {
      company: company || lead?.company || '',
      email: email || lead?.email || '',
      phone: phone || lead?.phone || '',
      segmento: segmento || lead?.segmento || '',
      origem: origem || lead?.origem || '',
      ticketPotencial: ticketPotencial || lead?.ticketPotencial || 0,
      segment: lead?.client?.segment || null
    };

    console.log('Pontuando lead com IA:', leadData);

    // Chama serviço de IA
    const scoreResult = await scoreLeadWithAI(leadData);

    // Salva score na base de dados
    if (lead) {
      await prisma.lead.update({
        where: { id: lead.id },
        data: {
          score: scoreResult.score,
          scoreBand: scoreResult.scoreBand,
          scoreReason: scoreResult.reasons.join('; '),
          nextActionType: scoreResult.nextAction,
          nextActionDate: new Date(Date.now() + 24 * 60 * 60 * 1000), // Amanhã
          nextActionReason: `IA recomenda: ${scoreResult.nextAction}`
        }
      });
    }

    return res.json(scoreResult);
  } catch (error) {
    console.error('Erro na rota de score:', error);
    return res.status(500).json({ 
      error: 'Erro ao pontuar lead',
      message: error.message 
    });
  }
});

module.exports = router;
