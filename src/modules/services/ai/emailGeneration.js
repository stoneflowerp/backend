const axios = require('axios');

async function generateFollowupEmail(leadData) {
  const {
    company,
    segmento,
    statusAtual,
    diasSemContato,
    ultimaAcao,
    ticketPotencial
  } = leadData;

  const prompt = `Gere um email de follow-up profissional em JSON:

Empresa: ${company}
Segmento: ${segmento}
Status: ${statusAtual}
Dias sem contato: ${diasSemContato}
Última ação: ${ultimaAcao}
Ticket: R$ ${ticketPotencial}

Retorne JSON:
{
  "assunto": "string",
  "corpo": "string",
  "cta": "string (chamada para ação)",
  "horario_envio_recomendado": "string (ex: 10:00)"
}`;

  const response = await axios.post('https://api.openai.com/v1/chat/completions', {
    model: 'gpt-4-turbo',
    messages: [{ role: 'user', content: prompt }]
  }, {
    headers: { 'Authorization': `Bearer ${process.env.OPENAI_API_KEY}` }
  });

  return JSON.parse(response.data.choices.message.content);
}

module.exports = { generateFollowupEmail };
