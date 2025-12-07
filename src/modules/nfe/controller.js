// controllers/nfeController.js

const nfeService = require('./service');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

/**
 * POST /nfe/:invoiceId/emit
 * Emite uma NFe
 */
exports.emitInvoice = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { invoiceId } = req.params;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se invoice pertence ao tenant
    const invoice = await prisma.invoice.findFirst({
      where: {
        id: parseInt(invoiceId),
        orderService: { tenantId }
      },
      include: {
        orderService: {
          include: {
            client: true,
            tenant: {
              select: {
                id: true,
                name: true,
                companyName: true,
                companyDocument: true,
                companyEmail: true
              }
            }
          }
        }
      }
    });

    if (!invoice) {
      return res.status(404).json({ error: 'Fatura não encontrada' });
    }

    if (invoice.nfeStatus === 'autorizado') {
      return res.status(400).json({ error: 'Esta NFe já foi emitida' });
    }

    if (invoice.status === 'cancelada') {
      return res.status(400).json({ error: 'Não é possível emitir NFe para fatura cancelada' });
    }

    // ✅ Preparar dados da NFe com informações do tenant
    const nfeResult = await nfeService.emitInvoice({
      invoiceNumber: invoice.invoiceNumber,
      total: invoice.total,
      subtotal: invoice.subtotal,
      taxAmount: invoice.taxAmount,
      discount: invoice.discount,
      client: invoice.orderService?.client?.name,
      clientDocument: invoice.orderService?.client?.documento,
      clientEmail: invoice.orderService?.client?.email,
      // Dados da empresa (tenant)
      company: invoice.orderService?.tenant?.companyName,
      companyDocument: invoice.orderService?.tenant?.companyDocument,
      companyEmail: invoice.orderService?.tenant?.companyEmail,
    });

    const updated = await prisma.invoice.update({
      where: { id: parseInt(invoiceId) },
      data: {
        nfeNumber: nfeResult.nfeNumber,
        nfeKey: nfeResult.nfeKey,
        nfeStatus: nfeResult.nfeStatus,
        nfeXml: nfeResult.nfeXml,
        danfeUrl: nfeResult.danfeUrl,
        protocolNumber: nfeResult.protocolNumber,
        nfeEmittedAt: new Date(),
        status: 'emitida',
      },
      include: {
        orderService: {
          select: {
            id: true,
            number: true,
            tenantId: true,
            client: { select: { name: true } }
          }
        }
      }
    });

    res.json({
      message: 'NFe emitida com sucesso',
      invoice: updated,
      nfe: {
        nfeNumber: nfeResult.nfeNumber,
        nfeKey: nfeResult.nfeKey,
        nfeStatus: nfeResult.nfeStatus,
        danfeUrl: nfeResult.danfeUrl,
        protocolNumber: nfeResult.protocolNumber
      }
    });
  } catch (err) {
    console.error('❌ Erro ao emitir NFe:', err);
    res.status(500).json({ 
      error: 'Erro ao emitir NFe',
      details: err.message 
    });
  }
};

/**
 * POST /nfe/:invoiceId/cancel
 * Cancela uma NFe
 */
exports.cancelInvoice = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { invoiceId } = req.params;
    const { motivo } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!motivo) {
      return res.status(400).json({ error: 'Motivo do cancelamento é obrigatório' });
    }

    // ✅ Verificar se invoice pertence ao tenant
    const invoice = await prisma.invoice.findFirst({
      where: {
        id: parseInt(invoiceId),
        orderService: { tenantId }
      },
      include: {
        orderService: {
          include: {
            client: true,
            tenant: {
              select: {
                id: true,
                name: true,
                companyName: true,
                companyDocument: true
              }
            }
          }
        }
      }
    });

    if (!invoice) {
      return res.status(404).json({ error: 'Fatura não encontrada' });
    }

    if (!invoice.nfeKey) {
      return res.status(400).json({ 
        error: 'Esta fatura não possui NFe emitida',
        nfeStatus: invoice.nfeStatus
      });
    }

    if (invoice.nfeStatus === 'cancelada') {
      return res.status(400).json({ error: 'Esta NFe já foi cancelada' });
    }

    // ✅ Chamar serviço de cancelamento com informações do tenant
    const cancelResult = await nfeService.cancelInvoice(
      invoice.nfeKey,
      motivo,
      invoice.orderService?.tenant?.companyDocument
    );

    const updated = await prisma.invoice.update({
      where: { id: parseInt(invoiceId) },
      data: {
        nfeStatus: 'cancelada',
        status: 'cancelada',
        nfeCanceledAt: new Date(),
      },
      include: {
        orderService: {
          select: {
            id: true,
            number: true,
            tenantId: true,
            client: { select: { name: true } }
          }
        }
      }
    });

    res.json({
      message: 'NFe cancelada com sucesso',
      invoice: updated,
      cancelResult
    });
  } catch (err) {
    console.error('❌ Erro ao cancelar NFe:', err);
    res.status(500).json({ 
      error: 'Erro ao cancelar NFe',
      details: err.message 
    });
  }
};

/**
 * GET /nfe/:invoiceId/status
 * Obtém status de uma NFe
 */
exports.getInvoiceStatus = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { invoiceId } = req.params;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se invoice pertence ao tenant
    const invoice = await prisma.invoice.findFirst({
      where: {
        id: parseInt(invoiceId),
        orderService: { tenantId }
      }
    });

    if (!invoice || !invoice.nfeKey) {
      return res.status(404).json({ error: 'NFe não encontrada' });
    }

    const status = await nfeService.getInvoiceStatus(invoice.nfeKey);

    // ✅ Atualizar status no banco se mudou
    if (status.nfeStatus && status.nfeStatus !== invoice.nfeStatus) {
      await prisma.invoice.update({
        where: { id: parseInt(invoiceId) },
        data: { nfeStatus: status.nfeStatus }
      });
    }

    res.json({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      nfeKey: invoice.nfeKey,
      nfeNumber: invoice.nfeNumber,
      status: status.nfeStatus,
      lastCheck: new Date(),
      ...status
    });
  } catch (err) {
    console.error('❌ Erro ao obter status:', err);
    res.status(500).json({ 
      error: 'Erro ao obter status da NFe',
      details: err.message 
    });
  }
};

/**
 * GET /nfe/:invoiceId/danfe
 * Obtém o DANFE (documento de autorização de NFe)
 */
exports.getDanfeUrl = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { invoiceId } = req.params;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se invoice pertence ao tenant
    const invoice = await prisma.invoice.findFirst({
      where: {
        id: parseInt(invoiceId),
        orderService: { tenantId }
      }
    });

    if (!invoice || !invoice.danfeUrl) {
      return res.status(404).json({ error: 'DANFE não disponível' });
    }

    res.json({
      invoiceId: invoice.id,
      danfeUrl: invoice.danfeUrl,
      nfeNumber: invoice.nfeNumber,
      nfeKey: invoice.nfeKey,
      nfeStatus: invoice.nfeStatus
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao obter DANFE',
      details: err.message 
    });
  }
};

/**
 * GET /nfe/invoices/pending
 * Lista faturas pendentes de emissão de NFe
 */
exports.getPendingInvoices = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Buscar faturas emitidas mas sem NFe
    const pendingInvoices = await prisma.invoice.findMany({
      where: {
        tenantId: tenantId,
        status: { in: ['emitida', 'pago_parcial', 'paga'] },
        OR: [
          { nfeStatus: null },
          { nfeStatus: 'pendente' },
          { nfeStatus: 'erro' }
        ]
      },
      include: {
        orderService: {
          select: {
            id: true,
            number: true,
            client: { select: { name: true } }
          }
        }
      },
      orderBy: { createdAt: 'asc' }
    });

    res.json({
      total: pendingInvoices.length,
      invoices: pendingInvoices.map(inv => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        total: inv.total,
        status: inv.status,
        nfeStatus: inv.nfeStatus,
        orderService: inv.orderService,
        createdAt: inv.createdAt
      }))
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao listar faturas pendentes',
      details: err.message 
    });
  }
};

/**
 * GET /nfe/summary
 * Resumo de NFes emitidas
 */
exports.getNfeSummary = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { startDate, endDate } = req.query;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const whereClause = {
      orderService: { tenantId }
    };

    if (startDate || endDate) {
      whereClause.nfeEmittedAt = {};
      if (startDate) {
        whereClause.nfeEmittedAt.gte = new Date(startDate);
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        whereClause.nfeEmittedAt.lte = end;
      }
    }

    const invoices = await prisma.invoice.findMany({
      where: whereClause,
      select: {
        id: true,
        invoiceNumber: true,
        nfeNumber: true,
        nfeStatus: true,
        total: true,
        nfeEmittedAt: true,
        orderService: {
          select: { client: { select: { name: true } } }
        }
      }
    });

    const summary = {
      period: {
        startDate: startDate || null,
        endDate: endDate || null
      },
      total: invoices.length,
      autorizado: invoices.filter(i => i.nfeStatus === 'autorizado').length,
      cancelada: invoices.filter(i => i.nfeStatus === 'cancelada').length,
      pendente: invoices.filter(i => i.nfeStatus === 'pendente').length,
      erro: invoices.filter(i => i.nfeStatus === 'erro').length,
      totalValue: invoices
        .filter(i => i.nfeStatus === 'autorizado')
        .reduce((sum, i) => sum + i.total, 0),
      invoices: invoices.map(inv => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        nfeNumber: inv.nfeNumber,
        nfeStatus: inv.nfeStatus,
        total: inv.total,
        client: inv.orderService?.client?.name,
        emittedAt: inv.nfeEmittedAt
      }))
    };

    res.json(summary);
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao gerar resumo de NFes',
      details: err.message 
    });
  }
};
