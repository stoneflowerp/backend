const opportunityService = require('../services/opportunityService');
const orderService = require('../services/opportunityService'); // (se tiver outro service de OS, ajuste aqui)

// ✅ GET /crm/opportunities - Listar com filtros
exports.getOpportunities = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res.status(400).json({ success: false, error: 'TenantId não encontrado' });
    }

    const { stage, vendorId, leadId } = req.query;

    const filters = { tenantId };
    if (stage) filters.stage = stage;
    if (vendorId) filters.vendorId = Number(vendorId);
    if (leadId) filters.leadId = Number(leadId);

    const opportunities = await opportunityService.getOpportunities(filters, tenantId);

    res.json({
      success: true,
      data: opportunities,
      total: opportunities.length,
    });
  } catch (err) {
    console.error('❌ Erro:', err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

// ✅ GET /crm/opportunities/:id - Detalhes
exports.getOpportunityById = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res.status(400).json({ success: false, error: 'TenantId não encontrado' });
    }

    const { id } = req.params;
    const opportunity = await opportunityService.getOpportunityById(Number(id), tenantId);

    if (!opportunity) {
      return res.status(404).json({
        success: false,
        error: 'Oportunidade não encontrada',
      });
    }

    res.json({
      success: true,
      data: opportunity,
    });
  } catch (err) {
    console.error('❌ Erro:', err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

// ✅ GET /crm/opportunities/pipeline - Resumo por estágio
exports.getOpportunitiesPipeline = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res.status(400).json({ success: false, error: 'TenantId não encontrado' });
    }

    const pipeline = await opportunityService.getOpportunitiesPipeline(tenantId);

    res.json({
      success: true,
      data: pipeline,
    });
  } catch (err) {
    console.error('❌ Erro:', err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

// ✅ GET /crm/opportunities/forecast/revenue - Receita esperada
exports.getForecastRevenue = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res.status(400).json({ success: false, error: 'TenantId não encontrado' });
    }

    const { stage, vendorId } = req.query;

    const filters = { tenantId };
    if (stage) filters.stage = stage;
    if (vendorId) filters.vendorId = Number(vendorId);

    const forecast = await opportunityService.getForecastRevenue(filters, tenantId);

    res.json({
      success: true,
      data: forecast,
    });
  } catch (err) {
    console.error('❌ Erro:', err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

// ✅ POST /crm/opportunities - Criar
exports.createOpportunity = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res.status(400).json({ success: false, error: 'TenantId não encontrado' });
    }

    const {
      title,
      description,
      leadId,
      vendorId,
      value,
      probability,
      stage,
      expectedClosureDate,
    } = req.body;

    if (!title || !leadId || !value) {
      return res.status(400).json({
        success: false,
        error: 'title, leadId e value são obrigatórios',
      });
    }

    const opportunity = await opportunityService.createOpportunity({
      tenantId,
      title,
      description: description || null,
      leadId: Number(leadId),
      vendorId: vendorId ? Number(vendorId) : null,
      value: parseFloat(value),
      probability: probability || 50,
      stage: stage || 'PROSPECCAO',
      expectedCloseDate: expectedClosureDate || null,
      accountId: req.user?.accountId || req.body.accountId || null,
    });

    res.status(201).json({
      success: true,
      data: opportunity,
      message: 'Oportunidade criada com sucesso',
    });
  } catch (err) {
    console.error('❌ Erro:', err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

// ✅ PUT /crm/opportunities/:id - Atualizar
exports.updateOpportunity = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res.status(400).json({ success: false, error: 'TenantId não encontrado' });
    }

    const { id } = req.params;
    const { title, description, value, probability, stage, expectedClosureDate, vendorId } = req.body;

    const opportunity = await opportunityService.updateOpportunity(
      Number(id),
      {
        title,
        description,
        value: value ? parseFloat(value) : undefined,
        probability,
        stage,
        expectedCloseDate: expectedClosureDate,
        vendorId: vendorId ? Number(vendorId) : undefined,
      },
      tenantId
    );

    res.json({
      success: true,
      data: opportunity,
      message: 'Oportunidade atualizada com sucesso',
    });
  } catch (err) {
    console.error('❌ Erro:', err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

// ✅ PATCH /crm/opportunities/:id/stage - Mover entre estágios
exports.updateOpportunityStage = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res.status(400).json({ success: false, error: 'TenantId não encontrado' });
    }

    const { id } = req.params;
    const { stage } = req.body;

    const validStages = ['PROSPECCAO', 'QUALIFICACAO', 'PROPOSTA', 'NEGOCIACAO', 'GANHA', 'PERDIDA'];

    if (!stage || !validStages.includes(stage)) {
      return res.status(400).json({
        success: false,
        error: `Stage inválido. Aceitos: ${validStages.join(', ')}`,
      });
    }

    const updateData = { stage };
    if (stage === 'GANHA') {
      updateData.closedAt = new Date();
    }

    const opportunity = await opportunityService.updateOpportunity(Number(id), updateData, tenantId);

    res.json({
      success: true,
      data: opportunity,
      message: `Oportunidade movida para ${stage}`,
    });
  } catch (err) {
    console.error('❌ Erro:', err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

// ✅ DELETE /crm/opportunities/:id - Deletar
exports.deleteOpportunity = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res.status(400).json({ success: false, error: 'TenantId não encontrado' });
    }

    const { id } = req.params;

    await opportunityService.deleteOpportunity(Number(id), tenantId);

    res.json({
      success: true,
      message: 'Oportunidade deletada com sucesso',
    });
  } catch (err) {
    console.error('❌ Erro:', err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

// Quando oportunidade vira GANHA
exports.updateStage = async (req, res) => {
  const tenantId = req.user?.tenantId;
  if (!tenantId) {
    return res.status(400).json({ success: false, error: 'TenantId não encontrado' });
  }

  const { id } = req.params;
  const { stage } = req.body;

  const opportunity = await opportunityService.updateOpportunity(Number(id), { stage }, tenantId);

  if (stage === 'GANHA') {
    await orderService.createOrderFromOpportunity(opportunity, tenantId);
  }

  res.json({ success: true, data: opportunity });
};
