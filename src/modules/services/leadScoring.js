// backend/src/modules/services/leadScoring.js
// ✅ Serviço de scoring de leads com Groq (IA)

import axios from 'axios';
import { prisma } from '../../utils/prisma.js';

/**
 * Calcula score do lead usando IA Groq
 */
async function scoreLeadWithAI(lead) {
  try {
    const groqApiKey = process.env.GROQ_API_KEY;

    if (!groqApiKey) {
      console.warn('⚠️  GROQ_API_KEY não configurada.');
      return {
        score: 50,
        reason: 'API não configurada',
        band: 'media',
      };
    }

    console.log('🤖 Chamando Groq para scoring...');

    const response = await axios.post(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        model: 'llama-3.3-70b-versatile',
        messages: [
          {
            role: 'system',
            content: `Você é especialista em qualificação de leads.
Retorne APENAS JSON:
{"score": 0-100, "reason": "texto", "band": "alta"|"media"|"baixa"}`,
          },
          {
            role: 'user',
            content: `Qualifique este lead para vendas:
            Nome empresa: ${lead.company || 'N/A'}
            Email: ${lead.email || 'N/A'}
            Telefone: ${lead.phone || 'N/A'}
            Segmento: ${lead.segmento || 'N/A'}
            Origem: ${lead.origem || 'N/A'}
            Valor potencial: R$ ${lead.ticketPotencial || 0}
            Contatos anteriores: ${lead.contactCount || 0}
            Score anterior: ${lead.score || 0}

            Retorne APENAS JSON válido com score (0-100), reason (texto curto) e band (alta/media/baixa).`,
          },


        ],
        temperature: 0.7,
        max_tokens: 200,
      },
      {
        headers: {
          Authorization: `Bearer ${groqApiKey}`,
          'Content-Type': 'application/json',
        },
      }
    );

    const content = response.data.choices[0].message.content;
    console.log('✅ Resposta:', content);

    let result = { score: 60, reason: 'Padrão', band: 'media' };

    try {
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        result = JSON.parse(jsonMatch[0]);
      }
    } catch (e) {
      console.warn('⚠️  Parse error:', e.message);
    }

    // Validar e limpar dados
    const score = Math.min(100, Math.max(0, parseInt(result.score) || 50));
    const band = ['alta', 'media', 'baixa'].includes(String(result.band).toLowerCase())
      ? String(result.band).toLowerCase()
      : 'media';
    const reason = String(result.reason || 'Score calculado pela IA');

    return { score, band, reason };
  }
  catch (error) {
    console.error('❌ Erro IA:', error.message);
    return { score: 45, band: 'media', reason: 'Erro ao chamar IA' };
  }
}

/**
 * Atualiza score do lead
 */
async function updateLeadScore(leadId, scoreData) {
  try {
    const updated = await prisma.lead.update({
      where: { id: leadId },
      data: {
        score: scoreData.score,
        scoreBand: scoreData.band,
        scoreReason: scoreData.reason,
        scoredAt: new Date(),
      },
    });

    console.log(`✅ Lead #${leadId} atualizado: score ${scoreData.score}`);
    return updated;
  } catch (error) {
    console.error(`❌ Erro update #${leadId}:`, error.message);
    throw error;
  }
}

/**
 * Processa scoring completo
 */
async function processLeadScoring(leadId) {
  try {
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      include: { owner: true },
    });

    if (!lead) {
      throw new Error(`Lead #${leadId} não encontrado`);
    }

    console.log(`\n📊 Scoring para: ${lead.company}`);

    const scoreData = await scoreLeadWithAI(lead);
    const updated = await updateLeadScore(leadId, scoreData);

    console.log(`✅ Score: ${scoreData.score} | Band: ${scoreData.band}`);
    return updated;
  } catch (error) {
    console.error('❌ Erro scoring:', error.message);
    throw error;
  }
}

/**
 * Batch scoring
 */
async function batchLeadScoring(leadIds) {
  console.log(`📈 Batch: ${leadIds.length} leads`);

  const results = [];
  for (const leadId of leadIds) {
    try {
      const result = await processLeadScoring(leadId);
      results.push({ leadId, success: true, result });
    } catch (error) {
      results.push({ leadId, success: false, error: error.message });
    }
  }

  console.log(`✅ Completo: ${results.filter(r => r.success).length}/${leadIds.length}`);
  return results;
}

/**
 * Recomendação de ação
 */
function getRecommendedAction(score) {
  if (score >= 80) {
    return { type: 'ligar', days: 1, reason: 'Alto potencial' };
  } else if (score >= 60) {
    return { type: 'email', days: 3, reason: 'Potencial médio' };
  } else if (score >= 40) {
    return { type: 'follow_up', days: 7, reason: 'Potencial baixo' };
  } else {
    return { type: 'revisao', days: 14, reason: 'Revisar dados' };
  }
}

export { scoreLeadWithAI, updateLeadScore, processLeadScoring, batchLeadScoring, getRecommendedAction };
