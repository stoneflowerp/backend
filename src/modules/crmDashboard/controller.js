const dashboardService = require('../services/crmDashboardService');


// ✅ GET /crm/dashboard/summary - Resumo KPIs
exports.getDashboardSummary = async (req, res) => {
  try {
    const summary = await dashboardService.getDashboardSummary();

    res.json({
      success: true,
      data: summary,
    });
  } catch (err) {
    console.error('❌ Erro ao buscar resumo do CRM:', err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

// ✅ GET /crm/dashboard/pipeline - Pipeline por estágio
exports.getPipeline = async (req, res) => {
  try {
    const { vendorId } = req.query;

    let filters = {};
    if (vendorId) filters.vendorId = Number(vendorId);

    const pipeline = await dashboardService.getPipelineData(filters);

    console.log('📊 Pipeline calculado:', pipeline);

    // ✅ IMPORTANTE: Retorne APENAS o pipeline, não wrapped em { success, data }
    res.json({
      success: true,
      data: pipeline,  // ← Aqui retorna o objeto direto
    });
  } catch (err) {
    console.error('❌ Erro ao buscar pipeline:', err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

// ✅ GET /crm/dashboard/vendor-performance - Performance por vendedor
exports.getVendorPerformance = async (req, res) => {
  try {
    const performance = await dashboardService.getVendorPerformance();

    res.json({
      success: true,
      data: performance,
    });
  } catch (err) {
    console.error('❌ Erro ao buscar performance:', err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};

// ✅ GET /crm/dashboard/conversion-metrics - Métricas de conversão
exports.getConversionMetrics = async (req, res) => {
  try {
    const metrics = await dashboardService.getConversionMetrics();

    res.json({
      success: true,
      data: metrics,
    });
  } catch (err) {
    console.error('❌ Erro ao buscar métricas:', err);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
};