const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

/**
 * GET /leads
 * Lista todos os leads com filtros e paginação (por tenant)
 */
async function listLeads(req, res) {
  try {
    const tenantId = req.user?.tenantId;
    console.log(req.user, 'tenant')
    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const { status, assignedTo, page = 0, limit = 20, search } = req.query;

    const where = { tenantId }; // 🔑 filtro por tenant

    if (status) where.status = status;
    if (assignedTo) where.assignedTo = parseInt(assignedTo);
    if (search) {
      where.OR = [
        { company: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [leads, total] = await Promise.all([
      prisma.lead.findMany({
        where,
        include: {
          owner: { select: { id: true, name: true } },
          client: { select: { id: true, name: true } },
        },
        skip: parseInt(page) * parseInt(limit),
        take: parseInt(limit),
        orderBy: { score: 'desc' },
      }),
      prisma.lead.count({ where }),
    ]);

    return res.json({
      data: leads,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(total / parseInt(limit)),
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
 * GET /leads/:id
 * Detalhes de um lead específico (do tenant)
 */
async function getLeadById(req, res) {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const { id } = req.params;
    const leadId = parseInt(id);

    if (isNaN(leadId)) {
      return res.status(400).json({ error: 'ID inválido' });
    }

    // usa findFirst com tenantId para garantir isolamento
    const lead = await prisma.lead.findFirst({
      where: { id: leadId, tenantId },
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
 * POST /leads
 * Cria um novo lead (no tenant do usuário)
 */
const createLead = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const { company, email, phone, segmento, origem, ticketPotencial, clientId } = req.body;

    const lead = await prisma.lead.create({
      data: {
        tenantId,              // 🔑 grava tenant
        ownerId: userId || null, // opcional: define dono padrão
        company,
        email,
        phone,
        segmento,
        origem,
        ticketPotencial,
        clientId: clientId ? parseInt(clientId) : null,
        status: 'NEW',
        score: 0,
        scoreBand: 'baixa',
      },
      include: { client: true },
    });

    return res.json(lead);
  } catch (err) {
    console.error('Erro ao criar lead:', err);
    return res.status(500).json({ error: err.message });
  }
};

/**
 * PUT /leads/:id
 * Atualiza um lead (do tenant)
 */
async function updateLead(req, res) {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const { id } = req.params;
    const leadId = parseInt(id);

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

    // garante que só atualiza se pertencer ao tenant
    const existing = await prisma.lead.findFirst({
      where: { id: leadId, tenantId },
    });

    if (!existing) {
      return res.status(404).json({ error: 'Lead não encontrado' });
    }

    const updated = await prisma.lead.update({
      where: { id: leadId },
      data: {
        company: company || undefined,
        email: email || undefined,
        phone: phone || undefined,
        segmento: segmento || undefined,
        origem: origem || undefined,
        ticketPotencial: ticketPotencial ? parseFloat(ticketPotencial) : undefined,
        assignedTo: assignedTo ? parseInt(assignedTo) : undefined,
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
 * POST /ai/generate-message
 * IA sempre olhando lead do tenant
 */
async function generateMessage(req, res) {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const { leadId, messageType } = req.body;

    if (!leadId || !messageType) {
      return res.status(400).json({
        error: 'leadId e messageType são obrigatórios',
      });
    }

    const lead = await prisma.lead.findFirst({
      where: { id: parseInt(leadId), tenantId },
      include: {
        notes: { orderBy: { createdAt: 'desc' }, take: 5 },
      },
    });

    if (!lead) {
      return res.status(404).json({ error: 'Lead não encontrado' });
    }

    const context = {
      company: lead.company,
      email: lead.email,
      segmento: lead.segmento,
      origem: lead.origem,
      ticketPotencial: lead.ticketPotencial,
      ultimosContatos: lead.notes.map((n) => n.text).join(' '),
    };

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
        Segmento: ${context.segmento}
        Valor estimado: R$ ${context.ticketPotencial || 'a definir'}
        
        A mensagem deve ser consultiva e destacar benefícios específicos para o segmento.`,
    };

    const prompt = prompts[messageType] || prompts.first_contact;
    const generatedMessage = await generateMessageWithAI(prompt);

    return res.json({
      leadId: parseInt(leadId),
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
 * POST /ai/score-lead
 */
async function scoreLead(req, res) {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const { leadId } = req.body;

    if (!leadId) {
      return res.status(400).json({ error: 'leadId é obrigatório' });
    }

    const lead = await prisma.lead.findFirst({
      where: { id: parseInt(leadId), tenantId },
      include: {
        notes: true,
      },
    });

    if (!lead) {
      return res.status(404).json({ error: 'Lead não encontrado' });
    }

    let score = 0;
    let reasons = [];

    if (lead.origem === 'indicacao') {
      score += 30;
      reasons.push('Origem: indicação (+30)');
    } else if (lead.origem === 'site') {
      score += 15;
      reasons.push('Origem: site (+15)');
    }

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

    if (lead.contactCount > 5) {
      score += 20;
      reasons.push(`Engajamento: ${lead.contactCount} contatos (+20)`);
    } else if (lead.contactCount > 0) {
      score += 10;
      reasons.push(`Engajamento: ${lead.contactCount} contatos (+10)`);
    }

    if (lead.lastContactAt) {
      const daysSinceContact = Math.floor(
        (new Date() - new Date(lead.lastContactAt)) / (1000 * 60 * 60 * 24)
      );
      if (daysSinceContact < 7) {
        score += 15;
        reasons.push('Contato recente (+15)');
      }
    }

    score = Math.min(score, 100);

    let scoreBand = 'baixa';
    if (score >= 70) {
      scoreBand = 'alta';
    } else if (score >= 40) {
      scoreBand = 'media';
    }

    await prisma.lead.update({
      where: { id: parseInt(leadId) },
      data: {
        score,
        scoreBand,
        scoreReason: reasons.join(' | '),
        scoredAt: new Date(),
      },
    });

    return res.json({
      leadId: parseInt(leadId),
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
 * POST /ai/next-action
 */
async function suggestNextAction(req, res) {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const { leadId } = req.body;

    if (!leadId) {
      return res.status(400).json({ error: 'leadId é obrigatório' });
    }

    const lead = await prisma.lead.findFirst({
      where: { id: parseInt(leadId), tenantId },
      include: {
        notes: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (!lead) {
      return res.status(404).json({ error: 'Lead não encontrado' });
    }

    let nextActionType = 'follow_up';
    let reason = 'Fazer follow-up padrão';

    if (lead.contactCount === 0) {
      nextActionType = 'ligar';
      reason = 'Primeiro contato: fazer uma ligação';
    } else if (lead.status === 'CONTACTED' && lead.contactCount < 3) {
      nextActionType = 'proposta';
      reason = 'Lead respondeu bem: enviar proposta de serviço';
    } else if (lead.status === 'NEGOTIATION') {
      nextActionType = 'visita';
      reason = 'Negociação avançada: agendar visita técnica';
    }

    const nextDate = getNextBusinessDay();

    await prisma.lead.update({
      where: { id: parseInt(leadId) },
      data: {
        nextActionType,
        nextActionDate: nextDate,
        nextActionReason: reason,
      },
    });

    return res.json({
      leadId: parseInt(leadId),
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

async function generateMessageWithAI(prompt) {
  return `Olá! 

Temos uma solução especializada para empresas de ${
    prompt.split('Segmento: ')[1]?.split('\n')[0] || 'seu segmento'
  } que pode aumentar sua eficiência operacional em até 40%.

Gostaríamos de conversar com você brevemente sobre seus desafios atuais e como poderíamos ajudar.

Qual seria o melhor horário para uma breve conversa esta semana?

Abraços,
[Seu Nome]`;
}

function getNextBusinessDay() {
  const now = new Date();
  const next = new Date(now);

  if (now.getDay() === 5) {
    next.setDate(next.getDate() + 3);
  } else if (now.getDay() === 6) {
    next.setDate(next.getDate() + 2);
  } else if (now.getDay() === 0) {
    next.setDate(next.getDate() + 1);
  } else {
    next.setDate(next.getDate() + 1);
  }

  next.setHours(9, 0, 0, 0);
  return next;
}

module.exports = {
  listLeads,
  getLeadById,
  createLead,
  updateLead,
  generateMessage,
  scoreLead,
  suggestNextAction,
};
