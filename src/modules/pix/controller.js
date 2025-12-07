// controllers/pixController.js

const pixService = require('./service');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

/**
 * POST /pix/:invoiceId/generate
 * Gera QR Code PIX para uma fatura
 */
exports.generatePixQrCode = async (req, res) => {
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
          select: {
            id: true,
            number: true,
            tenantId: true,
            client: { select: { name: true } }
          }
        }
      }
    });

    if (!invoice) {
      return res.status(404).json({ error: 'Fatura não encontrada' });
    }

    if (invoice.status === 'cancelada') {
      return res.status(400).json({ error: 'Não é possível gerar PIX para fatura cancelada' });
    }

    if (invoice.status === 'paga') {
      return res.status(400).json({ error: 'Fatura já está paga' });
    }

    // ✅ Chamar serviço com dados da fatura e tenant
    const pixResult = await pixService.generatePixQrCode({
      id: invoiceId,
      amount: invoice.total,
      invoiceNumber: invoice.invoiceNumber,
      tenantId: tenantId,
      tenantName: invoice.orderService?.tenantId,
      clientName: invoice.orderService?.client?.name
    });

    // ✅ Atualizar fatura com dados do PIX
    const updated = await prisma.invoice.update({
      where: { id: parseInt(invoiceId) },
      data: {
        pixQrCode: pixResult.pixQrCode,
        pixUrl: pixResult.pixUrl,
        pixCopyPaste: pixResult.pixCopyPaste,
        pixExpiresAt: pixResult.expiresIn 
          ? new Date(Date.now() + pixResult.expiresIn * 1000)
          : null,
        pixGeneratedAt: new Date(),
        status: 'emitida'
      },
      include: {
        orderService: {
          select: {
            number: true,
            client: { select: { name: true } }
          }
        }
      }
    });

    res.json({
      message: 'QR Code PIX gerado com sucesso',
      qrCode: pixResult.pixQrCode,
      copyPaste: pixResult.pixCopyPaste,
      expiresIn: pixResult.expiresIn,
      invoice: {
        id: updated.id,
        invoiceNumber: updated.invoiceNumber,
        total: updated.total,
        status: updated.status,
        orderNumber: updated.orderService?.number,
        client: updated.orderService?.client?.name,
        pixGeneratedAt: updated.pixGeneratedAt
      }
    });
  } catch (err) {
    console.error('❌ Erro ao gerar PIX:', err);
    res.status(500).json({ 
      error: 'Erro ao gerar QR Code PIX',
      details: err.message 
    });
  }
};

/**
 * GET /pix/:invoiceId/status
 * Verifica status de um PIX
 */
exports.checkPixStatus = async (req, res) => {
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

    if (!invoice || !invoice.pixUrl) {
      return res.status(404).json({ error: 'PIX não encontrado' });
    }

    if (!invoice.pixGeneratedAt) {
      return res.status(400).json({ 
        error: 'PIX não foi gerado para esta fatura'
      });
    }

    // ✅ Verificar se PIX expirou
    if (invoice.pixExpiresAt && new Date() > invoice.pixExpiresAt) {
      return res.status(400).json({
        error: 'PIX expirou',
        expiresAt: invoice.pixExpiresAt
      });
    }

    // Consultar status do PIX
    const status = await pixService.checkPixStatus(invoice.pixUrl);

    // ✅ Se pagamento foi recebido, atualizar fatura
    if (status.paid && status.paidAt) {
      await prisma.invoice.update({
        where: { id: parseInt(invoiceId) },
        data: {
          amountPaid: invoice.total,
          status: 'paga',
          paidAt: new Date(status.paidAt),
          pixPaidAt: new Date(status.paidAt)
        }
      });
    }

    res.json({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      total: invoice.total,
      amountPaid: invoice.amountPaid,
      pixStatus: status.status,
      paid: status.paid,
      paidAt: status.paidAt,
      expiresAt: invoice.pixExpiresAt,
      remaining: invoice.total - invoice.amountPaid
    });
  } catch (err) {
    console.error('❌ Erro ao verificar status:', err);
    res.status(500).json({ 
      error: 'Erro ao verificar status do PIX',
      details: err.message 
    });
  }
};

/**
 * POST /pix/:invoiceId/payment
 * Registra pagamento recebido via PIX
 */
exports.recordPixPayment = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { invoiceId } = req.params;
    const { amountPaid, transactionId } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!amountPaid || amountPaid <= 0) {
      return res.status(400).json({ error: 'Valor de pagamento inválido' });
    }

    // ✅ Verificar se invoice pertence ao tenant
    const invoice = await prisma.invoice.findFirst({
      where: {
        id: parseInt(invoiceId),
        orderService: { tenantId }
      }
    });

    if (!invoice) {
      return res.status(404).json({ error: 'Fatura não encontrada' });
    }

    if (invoice.status === 'cancelada') {
      return res.status(400).json({ error: 'Fatura cancelada' });
    }

    // Validar valor do pagamento
    const remaining = invoice.total - invoice.amountPaid;
    if (amountPaid > remaining) {
      return res.status(400).json({
        error: `Valor não pode ser maior que o saldo de R$ ${remaining.toFixed(2)}`
      });
    }

    // Criar registro de pagamento
    const payment = await prisma.payment.create({
      data: {
        invoiceId: parseInt(invoiceId),
        amount: Number(amountPaid),
        method: 'PIX',
        paidAt: new Date(),
        transactionId: transactionId || null
      }
    });

    // Atualizar fatura
    const newAmountPaid = invoice.amountPaid + amountPaid;
    let newStatus = invoice.status;

    if (newAmountPaid >= invoice.total) {
      newStatus = 'paga';
    } else if (newAmountPaid > 0) {
      newStatus = 'pago_parcial';
    }

    const updatedInvoice = await prisma.invoice.update({
      where: { id: parseInt(invoiceId) },
      data: {
        amountPaid: newAmountPaid,
        status: newStatus,
        pixPaidAt: newAmountPaid >= invoice.total ? new Date() : invoice.pixPaidAt,
        paidAt: newAmountPaid >= invoice.total ? new Date() : invoice.paidAt
      },
      include: {
        orderService: {
          select: {
            number: true,
            client: { select: { name: true } }
          }
        },
        payments: { where: { method: 'PIX' } }
      }
    });

    res.json({
      message: 'Pagamento PIX registrado com sucesso',
      invoice: {
        id: updatedInvoice.id,
        invoiceNumber: updatedInvoice.invoiceNumber,
        total: updatedInvoice.total,
        amountPaid: updatedInvoice.amountPaid,
        status: updatedInvoice.status,
        orderNumber: updatedInvoice.orderService?.number,
        client: updatedInvoice.orderService?.client?.name,
        remaining: updatedInvoice.total - updatedInvoice.amountPaid
      },
      payment: {
        id: payment.id,
        amount: payment.amount,
        method: payment.method,
        paidAt: payment.paidAt,
        transactionId: payment.transactionId
      }
    });
  } catch (err) {
    console.error('❌ Erro ao registrar pagamento:', err);
    res.status(500).json({ 
      error: 'Erro ao registrar pagamento PIX',
      details: err.message 
    });
  }
};

/**
 * GET /pix/invoices/pending
 * Lista faturas com PIX pendente
 */
exports.getPendingPixPayments = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Buscar faturas com PIX gerado mas não pago
    const invoices = await prisma.invoice.findMany({
      where: {
        orderService: { tenantId },
        pixUrl: { not: null },
        status: { in: ['emitida', 'pago_parcial'] }
      },
      include: {
        orderService: {
          select: {
            number: true,
            client: { select: { name: true } }
          }
        },
        payments: { where: { method: 'PIX' } }
      },
      orderBy: { pixGeneratedAt: 'desc' }
    });

    res.json({
      total: invoices.length,
      invoices: invoices.map(inv => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        total: inv.total,
        amountPaid: inv.amountPaid,
        remaining: inv.total - inv.amountPaid,
        status: inv.status,
        orderNumber: inv.orderService?.number,
        client: inv.orderService?.client?.name,
        pixGeneratedAt: inv.pixGeneratedAt,
        pixExpiresAt: inv.pixExpiresAt,
        daysUntilExpiry: inv.pixExpiresAt
          ? Math.ceil((new Date(inv.pixExpiresAt).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24))
          : null,
        pixPayments: inv.payments.length
      }))
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao listar PIX pendentes',
      details: err.message 
    });
  }
};

/**
 * GET /pix/summary
 * Resumo de PIX do tenant
 */
exports.getPixSummary = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { startDate, endDate } = req.query;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const whereClause = {
      orderService: { tenantId },
      pixUrl: { not: null }
    };

    if (startDate || endDate) {
      whereClause.pixGeneratedAt = {};
      if (startDate) {
        whereClause.pixGeneratedAt.gte = new Date(startDate);
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        whereClause.pixGeneratedAt.lte = end;
      }
    }

    const invoices = await prisma.invoice.findMany({
      where: whereClause,
      include: {
        orderService: {
          select: {
            client: { select: { name: true } }
          }
        },
        payments: { where: { method: 'PIX' } }
      }
    });

    const summary = {
      period: {
        startDate: startDate || null,
        endDate: endDate || null
      },
      total: {
        qrCodesGenerated: invoices.length,
        valuePending: invoices
          .filter(i => i.status !== 'paga')
          .reduce((sum, i) => sum + (i.total - i.amountPaid), 0),
        valuePaid: invoices
          .filter(i => i.status === 'paga')
          .reduce((sum, i) => sum + i.total, 0)
      },
      byStatus: {
        pending: invoices.filter(i => i.status === 'emitida').length,
        partial: invoices.filter(i => i.status === 'pago_parcial').length,
        paid: invoices.filter(i => i.status === 'paga').length
      },
      invoices: invoices.map(inv => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        total: inv.total,
        amountPaid: inv.amountPaid,
        status: inv.status,
        client: inv.orderService?.client?.name,
        pixPayments: inv.payments.length,
        generatedAt: inv.pixGeneratedAt,
        expiresAt: inv.pixExpiresAt,
        paidAt: inv.pixPaidAt
      }))
    };

    res.json(summary);
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao gerar resumo de PIX',
      details: err.message 
    });
  }
};
