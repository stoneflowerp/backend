const axios = require('axios');

/**
 * Gera proposta usando IA
 * @param {Object} leadData - Dados do lead
 * @returns {Promise<Object>} Proposta estruturada
 */
async function generateProposalWithAI(leadData) {
  const {
    company,
    email,
    segmento,
    ticketPotencial,
    clientHistory // historico de compras se existir
  } = leadData;

  const prompt = `Você é um especialista em propostas de calibração de equipamentos.

Gere uma proposta profissional em JSON para:
- Empresa: ${company}
- Segmento: ${segmento}
- Valor estimado: R$ ${ticketPotencial}
- Histórico: ${clientHistory || 'Novo cliente'}

Retorne um JSON com:
{
  "proposta_titulo": "string",
  "abertura": "string",
  "corpo_principal": [
    {
      "secao": "string",
      "conteudo": "string"
    }
  ],
  "valor_estimado_min": number,
  "valor_estimado_max": number,
  "prazo_entrega_dias": number,
  "condicoes_pagamento": "string",
  "fecha_proposta": "string"
}

Responda APENAS com JSON válido.`;

  try {
    const response = await axios.post('https://api.openai.com/v1/chat/completions', {
      model: 'gpt-4-turbo',
      messages: [
        {
          role: 'user',
          content: prompt
        }
      ],
      temperature: 0.7
    }, {
      headers: {
        'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`
      }
    });

    const result = JSON.parse(response.data.choices.message.content);
    return result;
  } catch (error) {
    console.error('Erro ao gerar proposta:', error);
    throw new Error('Falha ao gerar proposta');
  }
}

module.exports = { generateProposalWithAI };
