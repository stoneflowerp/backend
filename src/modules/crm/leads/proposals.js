const express = require('express');
const router = express.Router();
const { generateProposalWithAI } = require('../../services/ai/proposalGeneration');

// POST /api/crm/proposals/generate
router.post('/generate', async (req, res) => {
  try {
    const { leadId } = req.body;

    const lead = await prisma.lead.findUnique({
      where: { id: parseInt(leadId) },
      include: { client: true }
    });

    if (!lead) {
      return res.status(404).json({ error: 'Lead não encontrado' });
    }

    const proposalData = await generateProposalWithAI({
      company: lead.company,
      email: lead.email,
      segmento: lead.segmento,
      ticketPotencial: lead.ticketPotencial,
      clientHistory: lead.client ? `Cliente desde ${lead.client.createdAt.toLocaleDateString()}` : null
    });

    // Salva proposta como rascunho
    const proposal = await prisma.proposal.create({
      data: {
        leadId: lead.id,
        title: proposalData.proposta_titulo,
        content: JSON.stringify(proposalData),
        status: 'DRAFT',
        generatedByAI: true
      }
    });

    res.json(proposal);
  } catch (error) {
    console.error('Erro:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
    