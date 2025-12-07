const express = require('express');
const router = express.Router();
const dashboardController = require('../modules/crmDashboard/controller');

// ✅ GET /crm/dashboard/summary - Resumo KPIs
router.get('/summary', dashboardController.getDashboardSummary);

// ✅ GET /crm/dashboard/pipeline - Pipeline por estágio
router.get('/pipeline', dashboardController.getPipeline);

// ✅ GET /crm/dashboard/vendor-performance - Performance por vendedor
router.get('/vendor-performance', dashboardController.getVendorPerformance);

// ✅ GET /crm/dashboard/conversion-metrics - Métricas de conversão
router.get('/conversion-metrics', dashboardController.getConversionMetrics);

module.exports = router;