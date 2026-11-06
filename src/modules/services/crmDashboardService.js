const { id } = require("../finances/domain");
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

// ✅ Resumo KPIs do CRM
exports.getDashboardSummary = async (tenantId) => {
  tenantId = id(tenantId);
  try {
    // Total de Leads
    const totalLeads = await prisma.lead.count({ where: { tenantId } });
    const newLeads = await prisma.lead.count({
      where: { tenantId, status: "NEW" },
    });

    // Total de Oportunidades
    const totalOpportunities = await prisma.opportunity.count({
      where: { tenantId },
    });

    // Oportunidades por estágio
    const opportunities = await prisma.opportunity.findMany({
      where: { tenantId },
    });
    const totalValue = opportunities.reduce(
      (sum, opp) => sum + (opp.value || 0),
      0,
    );
    const forecastValue = opportunities.reduce(
      (sum, opp) => sum + ((opp.value || 0) * (opp.probability || 50)) / 100,
      0,
    );

    // Oportunidades ganhas
    const wonOpportunities = await prisma.opportunity.findMany({
      where: { tenantId, stage: "GANHA" },
    });
    const wonValue = wonOpportunities.reduce(
      (sum, opp) => sum + (opp.value || 0),
      0,
    );

    // Taxa de conversão (Oportunidades Ganhas / Total)
    const conversionRate =
      totalOpportunities > 0
        ? Math.round((wonOpportunities.length / totalOpportunities) * 100)
        : 0;

    return {
      totalLeads,
      newLeads,
      totalOpportunities,
      totalValue: parseFloat(totalValue.toFixed(2)),
      forecastValue: parseFloat(forecastValue.toFixed(2)),
      wonValue: parseFloat(wonValue.toFixed(2)),
      wonCount: wonOpportunities.length,
      conversionRate,
      avgValue:
        totalOpportunities > 0
          ? parseFloat((totalValue / totalOpportunities).toFixed(2))
          : 0,
    };
  } catch (err) {
    throw new Error(`Erro ao buscar resumo do CRM: ${err.message}`);
  }
};

exports.getPipelineData = async (filters = {}) => {
  filters = { ...filters, tenantId: id(filters.tenantId) };
  try {
    const stages = [
      "PROSPECCAO",
      "QUALIFICACAO",
      "PROPOSTA",
      "NEGOCIACAO",
      "GANHA",
      "PERDIDA",
    ];
    const pipeline = {};

    for (const stage of stages) {
      const whereClause = { stage, ...filters };
      const opportunities = await prisma.opportunity.findMany({
        where: whereClause,
      });

      const totalValue = opportunities.reduce(
        (sum, opp) => sum + (opp.value || 0),
        0,
      );
      const avgProbability =
        opportunities.length > 0
          ? Math.round(
              opportunities.reduce(
                (sum, opp) => sum + (opp.probability || 50),
                0,
              ) / opportunities.length,
            )
          : 0;
      const forecastValue = opportunities.reduce(
        (sum, opp) => sum + ((opp.value || 0) * (opp.probability || 50)) / 100,
        0,
      );

      pipeline[stage] = {
        count: opportunities.length,
        totalValue: parseFloat(totalValue.toFixed(2)),
        forecastValue: parseFloat(forecastValue.toFixed(2)),
        avgProbability,
      };
    }

    return pipeline;
  } catch (err) {
    throw new Error(`Erro ao buscar pipeline: ${err.message}`);
  }
};

// ✅ Performance por Vendedor (CORRIGIDO)
exports.getVendorPerformance = async (tenantId) => {
  tenantId = id(tenantId);
  try {
    // Buscar TODAS as oportunidades primeiro
    const opportunities = await prisma.opportunity.findMany({
      where: { tenantId },
      include: {
        vendor: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    // Agrupar por vendedor
    const vendorMap = new Map();

    opportunities.forEach((opp) => {
      if (opp.vendor) {
        const vendorId = opp.vendor.id;

        if (!vendorMap.has(vendorId)) {
          vendorMap.set(vendorId, {
            id: vendorId,
            name: opp.vendor.name,
            email: opp.vendor.email,
            opportunities: [],
          });
        }

        vendorMap.get(vendorId).opportunities.push(opp);
      }
    });

    // Calcular performance
    const performance = Array.from(vendorMap.values()).map((vendor) => {
      const totalOpportunities = vendor.opportunities.length;
      const wonOpportunities = vendor.opportunities.filter(
        (opp) => opp.stage === "GANHA",
      );
      const totalValue = vendor.opportunities.reduce(
        (sum, opp) => sum + (opp.value || 0),
        0,
      );
      const wonValue = wonOpportunities.reduce(
        (sum, opp) => sum + (opp.value || 0),
        0,
      );
      const conversionRate =
        totalOpportunities > 0
          ? Math.round((wonOpportunities.length / totalOpportunities) * 100)
          : 0;
      const avgDealValue =
        totalOpportunities > 0
          ? parseFloat((totalValue / totalOpportunities).toFixed(2))
          : 0;

      return {
        id: vendor.id,
        name: vendor.name,
        email: vendor.email,
        totalOpportunities,
        wonCount: wonOpportunities.length,
        totalValue: parseFloat(totalValue.toFixed(2)),
        wonValue: parseFloat(wonValue.toFixed(2)),
        conversionRate,
        avgDealValue,
      };
    });

    // Ordenar por valor ganho decrescente
    return performance.sort((a, b) => b.wonValue - a.wonValue);
  } catch (err) {
    throw new Error(`Erro ao buscar performance: ${err.message}`);
  }
};

// ✅ Métricas de Conversão
exports.getConversionMetrics = async (tenantId) => {
  tenantId = id(tenantId);
  try {
    const opportunities = await prisma.opportunity.findMany({
      where: { tenantId },
    });

    // Por estágio
    const conversionByStage = {
      prospeccao: 0,
      qualificacao: 0,
      proposta: 0,
      negociacao: 0,
      ganha: 0,
      perdida: 0,
    };

    opportunities.forEach((opp) => {
      const stage = opp.stage.toLowerCase();
      if (conversionByStage.hasOwnProperty(stage)) {
        conversionByStage[stage]++;
      }
    });

    // Taxa de cada estágio
    const total = opportunities.length;
    const conversionRate = {
      prospeccao:
        total > 0
          ? Math.round((conversionByStage.prospeccao / total) * 100)
          : 0,
      qualificacao:
        total > 0
          ? Math.round((conversionByStage.qualificacao / total) * 100)
          : 0,
      proposta:
        total > 0 ? Math.round((conversionByStage.proposta / total) * 100) : 0,
      negociacao:
        total > 0
          ? Math.round((conversionByStage.negociacao / total) * 100)
          : 0,
      ganha:
        total > 0 ? Math.round((conversionByStage.ganha / total) * 100) : 0,
      perdida:
        total > 0 ? Math.round((conversionByStage.perdida / total) * 100) : 0,
    };

    // Tempo médio por estágio (em dias)
    const timeByStage = {};
    const stages = ["PROSPECCAO", "QUALIFICACAO", "PROPOSTA", "NEGOCIACAO"];

    for (const stage of stages) {
      const stageOpps = opportunities.filter((opp) => opp.stage === stage);
      if (stageOpps.length > 0) {
        const totalDays = stageOpps.reduce((sum, opp) => {
          const daysDiff = Math.floor(
            (new Date() - new Date(opp.createdAt)) / (1000 * 60 * 60 * 24),
          );
          return sum + daysDiff;
        }, 0);
        timeByStage[stage.toLowerCase()] = Math.round(
          totalDays / stageOpps.length,
        );
      } else {
        timeByStage[stage.toLowerCase()] = 0;
      }
    }

    return {
      distribution: conversionByStage,
      conversionRate,
      timeByStage,
      totalOpportunities: total,
    };
  } catch (err) {
    throw new Error(`Erro ao buscar métricas: ${err.message}`);
  }
};
