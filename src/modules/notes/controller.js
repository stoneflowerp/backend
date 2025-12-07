// controllers/noteController.js

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

/**
 * POST /notes
 * Cria uma nova nota
 */
exports.createNote = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const { leadId, orderId, clientId, conteudo, tipo } = req.body;

    if (!conteudo || conteudo.trim().length === 0) {
      return res.status(400).json({ error: 'Conteúdo da nota é obrigatório' });
    }

    // ✅ Validar que pelo menos um contexto foi fornecido (lead, order ou client)
    if (!leadId && !orderId && !clientId) {
      return res.status(400).json({ 
        error: 'Pelo menos um de: leadId, orderId ou clientId é obrigatório' 
      });
    }

    // ✅ Se informou leadId, validar se lead pertence ao tenant
    if (leadId) {
      const lead = await prisma.lead.findFirst({
        where: {
          id: Number(leadId),
          tenantId
        }
      });

      if (!lead) {
        return res.status(404).json({ error: 'Lead não encontrado' });
      }
    }

    // ✅ Se informou orderId, validar se order pertence ao tenant
    if (orderId) {
      const order = await prisma.orderService.findFirst({
        where: {
          id: Number(orderId),
          tenantId
        }
      });

      if (!order) {
        return res.status(404).json({ error: 'Ordem de serviço não encontrada' });
      }
    }

    // ✅ Se informou clientId, validar se cliente pertence ao tenant
    if (clientId) {
      const client = await prisma.client.findFirst({
        where: {
          id: Number(clientId),
          tenantId
        }
      });

      if (!client) {
        return res.status(404).json({ error: 'Cliente não encontrado' });
      }
    }

    const note = await prisma.note.create({
      data: {
        leadId: leadId ? Number(leadId) : null,
        orderId: orderId ? Number(orderId) : null,
        clientId: clientId ? Number(clientId) : null,
        usuarioId: userId,
        tenantId, // ✅ Adicionar tenantId
        conteudo: conteudo.trim(),
        tipo: tipo || 'GERAL',
        criadoEm: new Date()
      },
      include: {
        usuario: {
          select: {
            id: true,
            name: true,
            email: true
          }
        }
      }
    });

    res.status(201).json(note);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
};

/**
 * GET /notes/lead/:leadId
 * Retorna todas as notas de um lead
 */
exports.getNotesByLead = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const leadId = Number(req.params.leadId);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se lead pertence ao tenant
    const lead = await prisma.lead.findFirst({
      where: {
        id: leadId,
        tenantId
      }
    });

    if (!lead) {
      return res.status(404).json({ error: 'Lead não encontrado' });
    }

    const notes = await prisma.note.findMany({
      where: {
        leadId,
        tenantId // ✅ Garantir isolamento por tenant
      },
      include: {
        usuario: {
          select: {
            id: true,
            name: true,
            email: true
          }
        }
      },
      orderBy: { criadoEm: 'desc' }
    });

    res.json(notes);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao listar notas do lead' });
  }
};

/**
 * GET /notes/order/:orderId
 * Retorna todas as notas de uma ordem de serviço
 */
exports.getNotesByOrder = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const orderId = Number(req.params.orderId);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se order pertence ao tenant
    const order = await prisma.orderService.findFirst({
      where: {
        id: orderId,
        tenantId
      }
    });

    if (!order) {
      return res.status(404).json({ error: 'Ordem de serviço não encontrada' });
    }

    const notes = await prisma.note.findMany({
      where: {
        orderId,
        tenantId // ✅ Garantir isolamento por tenant
      },
      include: {
        usuario: {
          select: {
            id: true,
            name: true,
            email: true
          }
        }
      },
      orderBy: { criadoEm: 'desc' }
    });

    res.json(notes);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao listar notas da ordem' });
  }
};

/**
 * GET /notes/client/:clientId
 * Retorna todas as notas de um cliente
 */
exports.getNotesByClient = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const clientId = Number(req.params.clientId);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se cliente pertence ao tenant
    const client = await prisma.client.findFirst({
      where: {
        id: clientId,
        tenantId
      }
    });

    if (!client) {
      return res.status(404).json({ error: 'Cliente não encontrado' });
    }

    const notes = await prisma.note.findMany({
      where: {
        clientId,
        tenantId // ✅ Garantir isolamento por tenant
      },
      include: {
        usuario: {
          select: {
            id: true,
            name: true,
            email: true
          }
        }
      },
      orderBy: { criadoEm: 'desc' }
    });

    res.json(notes);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao listar notas do cliente' });
  }
};

/**
 * GET /notes/:id
 * Retorna uma nota específica
 */
exports.getNoteById = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const noteId = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const note = await prisma.note.findFirst({
      where: {
        id: noteId,
        tenantId // ✅ Garantir isolamento por tenant
      },
      include: {
        usuario: {
          select: {
            id: true,
            name: true,
            email: true
          }
        }
      }
    });

    if (!note) {
      return res.status(404).json({ error: 'Nota não encontrada' });
    }

    res.json(note);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao buscar nota' });
  }
};

/**
 * PUT /notes/:id
 * Atualiza uma nota
 */
exports.updateNote = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const noteId = Number(req.params.id);
    const { conteudo, tipo } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!conteudo || conteudo.trim().length === 0) {
      return res.status(400).json({ error: 'Conteúdo da nota é obrigatório' });
    }

    // ✅ Verificar se nota pertence ao tenant
    const existingNote = await prisma.note.findFirst({
      where: {
        id: noteId,
        tenantId
      }
    });

    if (!existingNote) {
      return res.status(404).json({ error: 'Nota não encontrada' });
    }

    const updatedNote = await prisma.note.update({
      where: { id: noteId },
      data: {
        conteudo: conteudo.trim(),
        tipo: tipo || existingNote.tipo,
        atualizadoEm: new Date()
      },
      include: {
        usuario: {
          select: {
            id: true,
            name: true,
            email: true
          }
        }
      }
    });

    res.json(updatedNote);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
};

/**
 * DELETE /notes/:id
 * Deleta uma nota
 */
exports.deleteNote = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const noteId = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se nota pertence ao tenant
    const note = await prisma.note.findFirst({
      where: {
        id: noteId,
        tenantId
      }
    });

    if (!note) {
      return res.status(404).json({ error: 'Nota não encontrada' });
    }

    await prisma.note.delete({
      where: { id: noteId }
    });

    res.json({ success: true, message: 'Nota deletada com sucesso' });
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
};

/**
 * GET /notes/search
 * Busca notas por conteúdo
 */
exports.searchNotes = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { q, tipo, leadId, orderId, clientId } = req.query;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!q || q.trim().length === 0) {
      return res.status(400).json({ error: 'Termo de busca é obrigatório' });
    }

    const where = {
      tenantId,
      conteudo: {
        contains: q.trim(),
        mode: 'insensitive'
      },
      ...(tipo && { tipo }),
      ...(leadId && { leadId: Number(leadId) }),
      ...(orderId && { orderId: Number(orderId) }),
      ...(clientId && { clientId: Number(clientId) })
    };

    const notes = await prisma.note.findMany({
      where,
      include: {
        usuario: {
          select: {
            id: true,
            name: true,
            email: true
          }
        }
      },
      orderBy: { criadoEm: 'desc' },
      take: 50
    });

    res.json({
      total: notes.length,
      notes
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao buscar notas' });
  }
};

/**
 * GET /notes/recent
 * Retorna notas recentes do tenant
 */
exports.getRecentNotes = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { limit = 20 } = req.query;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const notes = await prisma.note.findMany({
      where: { tenantId },
      include: {
        usuario: {
          select: {
            id: true,
            name: true,
            email: true
          }
        }
      },
      orderBy: { criadoEm: 'desc' },
      take: Math.min(parseInt(limit), 100)
    });

    res.json(notes);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao listar notas recentes' });
  }
};
