// src/modules/crm/controller.js

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// ✅ Mock de provider de IA (por enquanto)
const AI_PROVIDER = 'openai'; // openai, anthropic, etc

/**
 * GET /crm/leads
 * Lista todos os leads com filtros e paginação
 */
export async function listLeads(req, res) {
  try {
    const { status, assignedTo, page = 0, limit = 20, search } = req.query;

    // Monta filtro
    const where = {};
    if (status) where.status = status;
    if (assignedTo) where.assignedTo = parseInt(assignedTo, 10);
    if (search) {
      where.OR = [
        { company: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }

    // Busca com paginação
    const [leads, total] = await Promise.all([
      prisma.lead.findMany({
        where,
        include: {
          owner: { select: { id: true, name: true } },
          client: { select: { id: true, name: true } },
        },
        skip: parseInt(page, 10) * parseInt(limit, 10),
        take: parseInt(limit, 10),
        orderBy: { score: 'desc' }, // Prioriza por score
      }),
      prisma.lead.count({ where }),
    ]);

    return res.json({
      data: leads,
      pagination: {
        total,
        page: parseInt(page, 10),
        limit: parseInt(limit, 10),
        totalPages: Math.ceil(total / parseInt(limit, 10)),
      },
    });
  } catch (error) {
    console.error('Erro ao listar leads:', error);
    return res.status(500).json({
      error: 'Erro ao listar leads',
      details: error instanceof Error ? error.message : 'Erro desconhecido',
    });
  }
}

/**
 * GET /crm/leads/:id
 * Detalhes de um lead específico
 */
export async function getLeadById(req, res) {
  try {
    const { id } = req.params;
    const leadId = parseInt(id, 10);

    if (isNaN(leadId)) {
      return res.status(400).json({ error: 'ID inválido' });
    }

    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      include: {
        owner: true,
        client: true,
        notes: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    });

    if (!lead) {
      return res.status(404).json({ error: 'Lead não encontrado' });
    }

    return res.json(lead);
  } catch (error) {
    console.error('Erro ao buscar lead:', error);
    return res.status(500).json({
      error: 'Erro ao buscar lead',
      details: error instanceof Error ? error.message : 'Erro desconhecido',
    });
  }
}

/**
 * POST /crm/leads
 * Cria um novo lead
 */
export async function createLead(req, res) {
  try {
    const {
      company,
      email,
      phone,
      segmento,
      origem,
      ticketPotencial,
      assignedTo,
    } = req.body;

    // Validação básica
    if (!company) {
      return res.status(400).json({
        error: 'Empresa é obrigatória',
      });
    }

    const lead = await prisma.lead.create({
      data: {
        company,
        email: email || null,
        phone: phone || null,
        segmento: segmento || null,
        origem: origem || null,
        ticketPotencial: ticketPotencial ? parseFloat(ticketPotencial) : null,
        assignedTo: assignedTo ? parseInt(assignedTo, 10) : null,
        status: 'NEW',
        score: 0,
        scoreBand: 'media', // mesma convenção usada no scoreLead
      },
    });

    return res.status(201).json(lead);
  } catch (error) {
    console.error('Erro ao criar lead:', error);
    return res.status(500).json({
      error: 'Erro ao criar lead',
      details: error instanceof Error ? error.message : 'Erro desconhecido',
    });
  }
}

/**
 * PUT /crm/leads/:id
 * Atualiza um lead
 */
export async function updateLead(req, res) {
  try {
    const { id } = req.params;
    const leadId = parseInt(id, 10);

    if (isNaN(leadId)) {
      return res.status(400).json({ error: 'ID inválido' });
    }

    const {
      company,
      email,
      phone,
      segmento,
      origem,
      ticketPotencial,
      assignedTo,
      status,
    } = req.body;

    const updated = await prisma.lead.update({
      where: { id: leadId },
      data: {
        company: company || undefined,
        email: email || undefined,
        phone: phone || undefined,
        segmento: segmento || undefined,
        origem: origem || undefined,
        ticketPotencial: ticketPotencial
          ? parseFloat(ticketPotencial)
          : undefined,
        assignedTo: assignedTo ? parseInt(assignedTo, 10) : undefined,
        status: status || undefined,
      },
      include: {
        owner: true,
        client: true,
      },
    });

    return res.json(updated);
  } catch (error) {
    console.error('Erro ao atualizar lead:', error);
    return res.status(500).json({
      error: 'Erro ao atualizar lead',
      details: error instanceof Error ? error.message : 'Erro desconhecido',
    });
  }
}

/**
 * POST /crm/ai/generate-message
 * ✨ PRIMEIRA FEATURE DE IA
 * Gera uma mensagem personalizada para contato com o lead
 */
export async function generateMessage(req, res) {
  try {
    const { leadId, messageType } = req.body; // messageType: 'first_contact', 'follow_up', 'proposal'

    if (!leadId || !messageType) {
      return res.status(400).json({
        error: 'leadId e messageType são obrigatórios',
      });
    }

    const lead = await prisma.lead.findUnique({
      where: { id: parseInt(leadId, 10) },
      include: {
        notes: { orderBy: { createdAt: 'desc' }, take: 5 },
      },
    });

    if (!lead) {
      return res.status(404).json({ error: 'Lead não encontrado' });
    }

    // Prepara contexto para a IA
    const context = {
      company: lead.company,
      email: lead.email,
      segmento: lead.segmento,
      origem: lead.origem,
      ticketPotencial: lead.ticketPotencial,
      ultimosContatos: lead.notes.map((n) => n.text).join(' '),
    };

    // Prompts por tipo de mensagem
    const prompts = {
      first_contact: `Gere um email profissional e conciso (máx 150 palavras) para primeiro contato com um potencial cliente:
- Empresa: ${context.company}
- Segmento: ${context.segmento || 'desconhecido'}
- Origem: ${context.origem || 'desconhecida'}
- Ticket potencial: R$ ${context.ticketPotencial || 'a definir'}

O email deve ser amigável, mostrar compreensão do segmento e propor uma breve conversa.`,

      follow_up: `Gere um follow-up professional (máx 100 palavras) para ${context.company}. 
Histórico de contatos: ${context.ultimosContatos || 'nenhum ainda'}

O follow-up deve ser educado, relembrar o primeiro contato e oferecer valor.`,

      proposal: `Gere uma introdução de proposta (máx 200 palavras) para ${context.company}.
Segmento: ${context.segmento || 'desconhecido'}
Valor estimado: R$ ${context.ticketPotencial || 'a definir'}

A mensagem deve ser consultiva e destacar benefícios específicos para o segmento.`,
    };

    const prompt = prompts[messageType] || prompts.first_contact;

    // TODO: Aqui você integraria com OpenAI / Anthropic de verdade
    const generatedMessage = await generateMessageWithAI(prompt, context, messageType);

    return res.json({
      leadId: parseInt(leadId, 10),
      messageType,
      message: generatedMessage,
      createdAt: new Date(),
    });
  } catch (error) {
    console.error('Erro ao gerar mensagem:', error);
    return res.status(500).json({
      error: 'Erro ao gerar mensagem',
      details: error instanceof Error ? error.message : 'Erro desconhecido',
    });
  }
}

/**
 * POST /crm/ai/score-lead
 * ✨ SEGUNDA FEATURE DE IA
 * Calcula score do lead usando IA + lógica
 */
export async function scoreLead(req, res) {
  try {
    const { leadId } = req.body;

    if (!leadId) {
      return res.status(400).json({ error: 'leadId é obrigatório' });
    }

    const lead = await prisma.lead.findUnique({
      where: { id: parseInt(leadId, 10) },
      include: {
        notes: true,
      },
    });

    if (!lead) {
      return res.status(404).json({ error: 'Lead não encontrado' });
    }

    // Calcula score com regras simples + IA
    let score = 0;
    const reasons = [];

    // Regra 1: Origem (indicação é mais valiosa)
    if (lead.origem === 'indicacao') {
      score += 30;
      reasons.push('Origem: indicação (+30)');
    } else if (lead.origem === 'site') {
      score += 15;
      reasons.push('Origem: site (+15)');
    }

    // Regra 2: Ticket potencial
    if (lead.ticketPotencial) {
      if (lead.ticketPotencial > 10000) {
        score += 25;
        reasons.push(`Ticket alto: R$ ${lead.ticketPotencial} (+25)`);
      } else if (lead.ticketPotencial > 5000) {
        score += 15;
        reasons.push(`Ticket médio: R$ ${lead.ticketPotencial} (+15)`);
      } else {
        score += 5;
        reasons.push(`Ticket baixo: R$ ${lead.ticketPotencial} (+5)`);
      }
    }

    // Regra 3: Engajamento (número de notas/contatos)
    const contactCount = typeof lead.contactCount === 'number'
      ? lead.contactCount
      : (lead.notes ? lead.notes.length : 0);

    if (contactCount > 5) {
      score += 20;
      reasons.push(`Engajamento: ${contactCount} contatos (+20)`);
    } else if (contactCount > 0) {
      score += 10;
      reasons.push(`Engajamento: ${contactCount} contatos (+10)`);
    }

    // Regra 4: Tempo desde último contato (usa lastContactAt ou última nota)
    const lastContactAt = lead.lastContactAt || (lead.notes[0]?.createdAt || null);

    if (lastContactAt) {
      const daysSinceContact = Math.floor(
        (new Date() - new Date(lastContactAt)) / (1000 * 60 * 60 * 24)
      );
      if (daysSinceContact < 7) {
        score += 15;
        reasons.push('Contato recente (+15)');
      } else if (daysSinceContact > 30) {
        score -= 10;
        reasons.push('Muito tempo sem contato (-10)');
      }
    }

    // Garante score entre 0 e 100
    score = Math.min(Math.max(score, 0), 100);

    // Define banda
    let scoreBand = 'baixa';
    if (score >= 70) {
      scoreBand = 'alta';
    } else if (score >= 40) {
      scoreBand = 'media';
    }

    // Atualiza no banco
    await prisma.lead.update({
      where: { id: parseInt(leadId, 10) },
      data: {
        score,
        scoreBand,
        scoreReason: reasons.join(' | '),
        scoredAt: new Date(),
        contactCount,      // opcional, se existir no schema
        lastContactAt: lastContactAt || null,
      },
    });

    return res.json({
      leadId: parseInt(leadId, 10),
      score,
      scoreBand,
      reason: reasons.join(' | '),
    });
  } catch (error) {
    console.error('Erro ao fazer score do lead:', error);
    return res.status(500).json({
      error: 'Erro ao fazer score',
      details: error instanceof Error ? error.message : 'Erro desconhecido',
    });
  }
}

/**
 * POST /crm/ai/next-action
 * ✨ TERCEIRA FEATURE DE IA
 * Sugere a próxima ação para um lead
 */
export async function suggestNextAction(req, res) {
  try {
    const { leadId } = req.body;

    if (!leadId) {
      return res.status(400).json({ error: 'leadId é obrigatório' });
    }

    const lead = await prisma.lead.findUnique({
      where: { id: parseInt(leadId, 10) },
      include: {
        notes: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (!lead) {
      return res.status(404).json({ error: 'Lead não encontrado' });
    }

    const contactCount = typeof lead.contactCount === 'number'
      ? lead.contactCount
      : (lead.notes ? lead.notes.length : 0);

    // Lógica simples para sugerir próxima ação
    let nextActionType = 'follow_up';
    let reason = 'Fazer follow-up padrão';

    // Se nunca foi contatado, ligar
    if (contactCount === 0) {
      nextActionType = 'ligar';
      reason = 'Primeiro contato: fazer uma ligação';
    }
    // Se foi contatado mas sem resposta, enviar proposta
    else if (lead.status === 'CONTACTED' && contactCount < 3) {
      nextActionType = 'proposta';
      reason = 'Lead respondeu bem: enviar proposta de serviço';
    }
    // Se em negociação, agendar visita
    else if (lead.status === 'NEGOTIATION') {
      nextActionType = 'visita';
      reason = 'Negociação avançada: agendar visita técnica';
    }

    // Próximo dia útil
    const nextDate = getNextBusinessDay();

    await prisma.lead.update({
      where: { id: parseInt(leadId, 10) },
      data: {
        nextActionType,
        nextActionDate: nextDate,
        nextActionReason: reason,
      },
    });

    return res.json({
      leadId: parseInt(leadId, 10),
      nextActionType,
      nextActionDate: nextDate,
      reason,
    });
  } catch (error) {
    console.error('Erro ao sugerir próxima ação:', error);
    return res.status(500).json({
      error: 'Erro ao sugerir ação',
      details: error instanceof Error ? error.message : 'Erro desconhecido',
    });
  }
}

// ============== HELPERS ==============

/**
 * Mock: Gera uma mensagem com IA (você vai substituir por chamada real)
 */
async function generateMessageWithAI(prompt, context, messageType) {
  // TODO: Substituir por chamada real à OpenAI / Anthropic
  // const response = await openai.createCompletion({ ... })

  // Por enquanto usa alguns templates simples, mas já usando o contexto
  if (messageType === 'first_contact') {
    return `Olá ${context.company}!

Somos especializados em empresas do segmento de ${context.segmento || 'serviços'} e temos ajudado negócios como o seu a organizar operação e atendimento.

Gostaria de agendar uma breve conversa para entender melhor sua realidade e apresentar como o StoneFlow ERP pode apoiar sua rotina.

Qual o melhor dia e horário para você esta semana?

Abraços,
[Seu Nome]`;
  }

  if (messageType === 'follow_up') {
    return `Olá ${context.company}, tudo bem?

Passando para dar continuidade ao nosso último contato sobre o StoneFlow ERP. 
Fico à disposição para tirar dúvidas e mostrar, na prática, como podemos ajudar a otimizar seus processos.

Podemos agendar uma rápida demonstração nos próximos dias?

Abraços,
[Seu Nome]`;
  }

  if (messageType === 'proposal') {
    return `Olá ${context.company}!

Com base no que conversamos e no ticket estimado em R$ ${context.ticketPotencial || 'a definir'}, preparei uma proposta personalizada focada em melhorar o controle das suas ordens de serviço, clientes e faturamento.

Anexei a proposta para sua avaliação. 
Podemos marcar uma reunião rápida para revisar juntos e ajustar o que for necessário?

Abraços,
[Seu Nome]`;
  }

  // fallback genérico
  return `Olá ${context.company}!

Gostaria de dar continuidade à nossa conversa sobre soluções para sua operação.

Se fizer sentido, podemos agendar uma rápida conversa nos próximos dias.

Abraços,
[Seu Nome]`;
}

/**
 * Helper: Retorna próximo dia útil
 */
function getNextBusinessDay() {
  const now = new Date();
  const next = new Date(now);

  // Se for sexta (5) ou sábado (6) ou domingo (0), vai para segunda
  if (now.getDay() === 5) {
    next.setDate(next.getDate() + 3); // Sexta → segunda
  } else if (now.getDay() === 6) {
    next.setDate(next.getDate() + 2); // Sábado → segunda
  } else if (now.getDay() === 0) {
    next.setDate(next.getDate() + 1); // Domingo → segunda
  } else {
    next.setDate(next.getDate() + 1); // Próximo dia útil
  }

  next.setHours(9, 0, 0, 0); // 9h da manhã
  return next;
}

export async function analyzeLead(req, res) {
  try {
    const { leadId } = req.body;

    if (!leadId) {
      return res.status(400).json({
        error: 'leadId é obrigatório',
      });
    }

    const lead = await prisma.lead.findUnique({
      where: { id: parseInt(leadId, 10) },
      include: {
        notes: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    });

    if (!lead) {
      return res.status(404).json({ error: 'Lead não encontrado' });
    }

    // ============ CALCULA SCORE BAND ============
    let score = 0;
    const scoreReasons = [];

    // Origem
    if (lead.origem === 'indicacao') {
      score += 30;
      scoreReasons.push('Origem: indicação (+30)');
    } else if (lead.origem === 'site') {
      score += 15;
      scoreReasons.push('Origem: site (+15)');
    } else if (lead.origem === 'evento') {
      score += 20;
      scoreReasons.push('Origem: evento (+20)');
    }

    // Ticket
    if (lead.ticketPotencial) {
      if (lead.ticketPotencial > 10000) {
        score += 25;
        scoreReasons.push(`Ticket alto: R$ ${lead.ticketPotencial} (+25)`);
      } else if (lead.ticketPotencial > 5000) {
        score += 15;
        scoreReasons.push(`Ticket médio: R$ ${lead.ticketPotencial} (+15)`);
      } else {
        score += 5;
        scoreReasons.push(`Ticket baixo: R$ ${lead.ticketPotencial} (+5)`);
      }
    }

    // Engajamento
    const contactCount = lead.notes ? lead.notes.length : 0;
    if (contactCount > 5) {
      score += 20;
      scoreReasons.push(`Engajamento: ${contactCount} contatos (+20)`);
    } else if (contactCount > 0) {
      score += 10;
      scoreReasons.push(`Engajamento: ${contactCount} contatos (+10)`);
    }

    // Tempo desde último contato
    if (lead.notes && lead.notes.length > 0) {
      const lastContact = new Date(lead.notes[0].createdAt);
      const daysSince = Math.floor((new Date() - lastContact) / (1000 * 60 * 60 * 24));

      if (daysSince < 7) {
        score += 15;
        scoreReasons.push('Contato recente (+15)');
      } else if (daysSince > 30) {
        score -= 10;
        scoreReasons.push('Muito tempo sem contato (-10)');
      }
    }

    // Garante entre 0-100
    score = Math.min(Math.max(score, 0), 100);

    // Define score band
    let scoreBand = 'MORNO';
    if (score >= 70) {
      scoreBand = 'QUENTE';
    } else if (score < 40) {
      scoreBand = 'FRIO';
    }

    // ============ CALCULA PROBABILIDADE DE CONVERSÃO ============
    // Fórmula: score (70%) + engajamento (20%) + tempo recente (10%)
    const engagementScore = Math.min(contactCount * 15, 100);
    const recencyBonus = contactCount > 0 && lead.notes ? 10 : 0;
    const conversionProbability = Math.round((score * 0.7) + (engagementScore * 0.2) + recencyBonus);

    // ============ CALCULA TEMPO ESTIMADO DE FECHAMENTO ============
    let estimatedClosureTime = '3+ semanas';
    if (scoreBand === 'QUENTE') {
      estimatedClosureTime = '3-5 dias';
    } else if (scoreBand === 'MORNO') {
      estimatedClosureTime = '1-2 semanas';
    }

    // ============ CALCULA VALOR ESTIMADO ============
    const estimatedValue = lead.ticketPotencial || (score > 0 ? 5000 + (score * 50) : null);

    // ============ PRÓXIMA AÇÃO RECOMENDADA ============
    let nextAction = 'Fazer follow-up (acompanhamento) padrão';
    if (scoreBand === 'QUENTE') {
      if (lead.status === 'PROPOSAL') {
        nextAction = 'Enviar proposta final e agendar assinatura';
      } else if (lead.status === 'NEGOTIATION') {
        nextAction = 'Agendar reunião de fechamento';
      } else {
        nextAction = 'Enviar proposta personalizada';
      }
    } else if (scoreBand === 'MORNO') {
      if (contactCount === 0) {
        nextAction = 'Fazer primeiro contato via ligação';
      } else if (lead.status === 'CONTACTED') {
        nextAction = 'Enviar proposta de serviço';
      } else {
        nextAction = 'Fazer follow-up com oferta especial';
      }
    } else {
      if (contactCount === 0) {
        nextAction = 'Qualificar lead via ligação/email';
      } else if (contactCount < 3) {
        nextAction = 'Reengajar com conteúdo de valor';
      } else {
        nextAction = 'Desqualificar ou revisar estratégia';
      }
    }

    // ============ SUGESTÕES DE IA ============
    const suggestions = [];

    // Sugestão 1: Baseada em score
    if (scoreBand === 'QUENTE') {
      suggestions.push({
        type: 'ACTION',
        title: 'Enviar Proposta Personalizada',
        description: `Com score ${score}/100, este lead tem alto potencial de conversão`,
        priority: 'ALTA',
        confidence: Math.min(score + 20, 100),
        actionItems: [
          'Preparar proposta com benefícios específicos',
          'Agendar reunião de apresentação',
          'Preparar demo do sistema',
        ],
      });
    } else if (scoreBand === 'MORNO') {
      suggestions.push({
        type: 'ACTION',
        title: 'Ligar para Qualificar',
        description: `Score médio (${score}/100): confirmar necessidade e urgência`,
        priority: 'MEDIA',
        confidence: 75,
        actionItems: [
          'Preparar roteiro de qualificação',
          'Verificar orçamento disponível',
          'Identificar decisor',
        ],
      });
    }

    // Sugestão 2: Follow-up
    suggestions.push({
      type: 'FOLLOW_UP',
      title: `Follow-up em ${estimatedClosureTime}`,
      description: 'Ideal para consolidar relacionamento',
      priority: contactCount === 0 ? 'ALTA' : 'MEDIA',
      confidence: 80,
      actionItems: [
        'Preparar email de follow-up',
        'Agendar no calendário',
        'Preparar argumentos de valor',
      ],
    });

    // Sugestão 3: Estratégia de engajamento
    if (lead.segmento) {
      suggestions.push({
        type: 'ENGAGEMENT',
        title: `Conteúdo para ${lead.segmento}`,
        description: 'Enviar artigos/cases de sucesso do segmento',
        priority: 'MEDIA',
        confidence: 70,
        actionItems: [
          `Buscar cases de sucesso em ${lead.segmento}`,
          'Preparar email com conteúdo relevante',
          'Agendar nova tentativa de contato',
        ],
      });
    }

    // ============ RETORNA ANÁLISE COMPLETA ============
    return res.json({
      success: true,
      data: {
        leadId: parseInt(leadId, 10),
        company: lead.company,
        scoreBand,
        score,
        scoreReasons,
        nextAction,
        suggestions: suggestions.slice(0, 3), // Top 3 sugestões
        conversionProbability,
        estimatedClosureTime,
        estimatedValue,
        contactCount,
        lastContact: lead.notes[0]?.createdAt || null,
        status: lead.status,
      },
    });
  } catch (error) {
    console.error('Erro ao analisar lead:', error);
    return res.status(500).json({
      error: 'Erro ao analisar lead',
      details: error instanceof Error ? error.message : 'Erro desconhecido',
    });
  }
}

/**
 * POST /crm/ai/suggest-proposal
 * Sugere valor e estratégia de proposta
 */
export async function suggestProposal(req, res) {
  try {
    const { leadId } = req.body;

    if (!leadId) {
      return res.status(400).json({ error: 'leadId é obrigatório' });
    }

    const lead = await prisma.lead.findUnique({
      where: { id: parseInt(leadId, 10) },
    });

    if (!lead) {
      return res.status(404).json({ error: 'Lead não encontrado' });
    }

    // Calcula valor sugerido baseado no ticket potencial e score
    let suggestedValue = lead.ticketPotencial || 5000;

    // Ajusta por score
    if (lead.score >= 70) {
      suggestedValue = suggestedValue * 1.2; // +20% para leads quentes
    } else if (lead.score < 40) {
      suggestedValue = suggestedValue * 0.8; // -20% para leads frios
    }

    // Estratégia baseada no segmento
    const strategies = {
      saas: 'Ofereça trial de 30 dias + suporte dedicado',
      serviços: 'Apresente pacote com consultoria inclusa',
      tecnologia: 'Destaque integrações e escalabilidade',
      industria: 'Foque em ROI e economia de custos',
      retail: 'Recomende módulo de gestão de estoque',
      outro: 'Customize conforme necessidade do cliente',
    };

    const presentationStrategy =
      strategies[lead.segmento?.toLowerCase()] || strategies.outro;

    // Pontos-chave para apresentação
    const keyPoints = [
      'Reduza tempo operacional em 40%',
      'Melhore visibilidade do negócio',
      'Integre com ferramentas existentes',
      'Suporte técnico 24/7',
      'Escalabilidade conforme crescimento',
    ];

    return res.json({
      success: true,
      data: {
        leadId: parseInt(leadId, 10),
        company: lead.company,
        suggestedValue: Math.round(suggestedValue),
        presentationStrategy,
        keyPoints,
        confidence: Math.min(lead.score + 20, 95),
      },
    });
  } catch (error) {
    console.error('❌ Erro ao sugerir proposta:', error);
    return res.status(500).json({
      error: 'Erro ao sugerir proposta',
      details: error instanceof Error ? error.message : 'Erro desconhecido',
    });
  }
}

/**
 * POST /crm/ai/optimize-followup
 * Otimiza sequência de follow-ups
 */
export async function optimizeFollowUpSequence(req, res) {
  try {
    const { leadId } = req.body;

    if (!leadId) {
      return res.status(400).json({ error: 'leadId é obrigatório' });
    }

    const lead = await prisma.lead.findUnique({
      where: { id: parseInt(leadId, 10) },
      include: { interactions: true },
    });

    if (!lead) {
      return res.status(404).json({ error: 'Lead não encontrado' });
    }

    const contactCount = lead.interactions?.length || 0;

    // Sequência recomendada baseada em score e contatos
    let sequence = [];

    if (contactCount === 0) {
      // Primeiro contato
      sequence = [
        {
          step: 1,
          type: 'LIGAR',
          daysFromNow: 0,
          message: 'Ligar para apresentação inicial',
        },
        {
          step: 2,
          type: 'EMAIL',
          daysFromNow: 2,
          message: 'Enviar proposta via email',
        },
        {
          step: 3,
          type: 'FOLLOW_UP',
          daysFromNow: 7,
          message: 'Follow-up para validar interesse',
        },
      ];
    } else if (contactCount === 1) {
      // Segundo contato
      sequence = [
        {
          step: 1,
          type: 'EMAIL',
          daysFromNow: 1,
          message: 'Enviar documentação complementar',
        },
        {
          step: 2,
          type: 'FOLLOW_UP',
          daysFromNow: 3,
          message: 'Check-in: tirar dúvidas',
        },
        {
          step: 3,
          type: 'VISIT',
          daysFromNow: 7,
          message: 'Agendar visita de demonstração',
        },
      ];
    } else if (contactCount <= 3) {
      // Em negociação
      sequence = [
        {
          step: 1,
          type: 'PROPOSAL',
          daysFromNow: 0,
          message: 'Enviar proposta customizada',
        },
        {
          step: 2,
          type: 'FOLLOW_UP',
          daysFromNow: 5,
          message: 'Validar detalhes da proposta',
        },
        {
          step: 3,
          type: 'VISIT',
          daysFromNow: 10,
          message: 'Reunião de fechamento',
        },
      ];
    } else {
      // Muitos contatos
      sequence = [
        {
          step: 1,
          type: 'FOLLOW_UP',
          daysFromNow: 2,
          message: 'Follow-up: qual é a decisão?',
        },
        {
          step: 2,
          type: 'PROPOSAL',
          daysFromNow: 7,
          message: 'Oferta com desconto por tempo limitado',
        },
        {
          step: 3,
          type: 'REVIEW',
          daysFromNow: 14,
          message: 'Revisar se ainda há interesse',
        },
      ];
    }

    return res.json({
      success: true,
      data: {
        leadId: parseInt(leadId, 10),
        company: lead.company,
        sequence,
        totalSteps: sequence.length,
        estimatedDays: sequence[sequence.length - 1]?.daysFromNow || 0,
      },
    });
  } catch (error) {
    console.error('❌ Erro ao otimizar follow-up:', error);
    return res.status(500).json({
      error: 'Erro ao otimizar follow-up',
      details: error instanceof Error ? error.message : 'Erro desconhecido',
    });
  }
}

// src/modules/leads/controller.js - getDailySuggestions

export async function getDailySuggestions(req, res) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Não autenticado' });
    }

    console.log(`[getDailySuggestions] Buscando leads para userId: ${userId}`);

    // Busca leads do usuário (conforme seu schema)
    const leads = await prisma.lead.findMany({
      where: {
        assignedTo: userId,
        status: { not: 'WON' }, // Exclui won
      },
      include: {
        notes: {
          orderBy: { createdAt: 'desc' },
          take: 1, // Pega a nota mais recente
        },
        client: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
          },
        },
      },
      orderBy: { score: 'desc' }, // Ordena por score
      take: 50,
    });

    console.log(`✅ Encontrados ${leads.length} leads`);

    if (leads.length === 0) {
      return res.json({
        success: true,
        data: {
          totalLeads: 0,
          byScoreBand: { QUENTE: 0, MORNO: 0, FRIO: 0 },
          suggestions: [],
          tasksCreatedByAI: 0,
          message: '✅ Nenhum lead disponível no momento',
        },
      });
    }

    // Normalizar scoreBand (seu schema usa "media" mas vamos padronizar)
    const normalizeScoreBand = (band) => {
      if (!band) return 'MORNO';
      const lower = band.toLowerCase();
      if (lower === 'alta' || lower === 'quente') return 'QUENTE';
      if (lower === 'baixa' || lower === 'frio') return 'FRIO';
      return 'MORNO';
    };

    // Agrupa por score band
    const byScoreBand = {
      QUENTE: leads.filter((l) => normalizeScoreBand(l.scoreBand) === 'QUENTE').length,
      MORNO: leads.filter((l) => normalizeScoreBand(l.scoreBand) === 'MORNO').length,
      FRIO: leads.filter((l) => normalizeScoreBand(l.scoreBand) === 'FRIO').length,
    };

    // Top 5 leads para sugestões
    const suggestions = leads
      .slice(0, 5)
      .map((lead) => {
        // Calcula dias sem contato
        let daysWithoutContact = null;
        if (lead.notes && lead.notes.length > 0) {
          const lastNoteDate = new Date(lead.notes[0].createdAt);
          const now = new Date();
          daysWithoutContact = Math.floor((now.getTime() - lastNoteDate.getTime()) / (1000 * 60 * 60 * 24));
        } else if (lead.lastContactAt) {
          const lastContactDate = new Date(lead.lastContactAt);
          const now = new Date();
          daysWithoutContact = Math.floor((now.getTime() - lastContactDate.getTime()) / (1000 * 60 * 60 * 24));
        }

        return {
          id: lead.id,
          company: lead.company || lead.client?.name || 'Lead sem nome',
          email: lead.email || lead.client?.email || undefined,
          phone: lead.phone || lead.client?.phone || undefined,
          segmento: lead.segmento || undefined,
          ticketPotencial: lead.ticketPotencial || undefined,
          score: lead.score || 0,
          scoreBand: normalizeScoreBand(lead.scoreBand),
          nextActionType: lead.nextActionType || 'FOLLOW_UP',
          scoreReason: lead.scoreReason || undefined,
          status: lead.status,
          daysWithoutContact,
        };
      });

    console.log(`✅ Retornando ${suggestions.length} sugestões`);
    console.log('Primeira sugestão:', suggestions[0]);

    // Conta tarefas criadas hoje pela IA
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const tasksCreatedToday = await prisma.task.findMany({
      where: {
        vendorId: userId,
        autoCreated: true,
        createdAt: {
          gte: today,
        },
      },
      select: { id: true },
    });

    return res.json({
      success: true,
      data: {
        totalLeads: leads.length,
        byScoreBand,
        suggestions,
        tasksCreatedByAI: tasksCreatedToday.length,
        message: `✅ ${suggestions.length} leads top + ${tasksCreatedToday.length} tarefas criadas pela IA`,
      },
    });
  } catch (error) {
    console.error('❌ Erro em getDailySuggestions:', error);
    return res.status(500).json({
      error: 'Erro ao buscar sugestões',
      details: error instanceof Error ? error.message : 'Erro desconhecido',
    });
  }
}

/**
 * GET /api/leads/ai/tasks-today
 * Retorna as tarefas criadas pela IA hoje
 */
export async function getAITasksToday(req, res) {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Não autenticado' });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const tasks = await prisma.task.findMany({
      where: {
        vendorId: userId,
        autoCreated: true,
        createdAt: {
          gte: today,
        },
      },
      include: {
        lead: {
          select: {
            id: true,
            company: true,
            score: true,
            scoreBand: true,
            client: {
              select: {
                name: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    console.log(`✅ Encontradas ${tasks.length} tarefas para hoje`);

    return res.json({
      success: true,
      data: tasks,
    });
  } catch (error) {
    console.error('❌ Erro em getAITasksToday:', error);
    return res.status(500).json({ error: 'Erro ao buscar tarefas' });
  }
}