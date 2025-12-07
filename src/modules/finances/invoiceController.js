// controllers/invoiceArController.js

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * GET /invoices/:id
 * Retorna todos os detalhes de uma fatura específica
 */
export async function getInvoiceById(req, res) {
  try {
    const tenantId = req.user?.tenantId;
    const { id } = req.params;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se invoice pertence ao tenant
    const invoice = await prisma.invoice.findFirst({
      where: {
        id: parseInt(id),
        orderService: { tenantId }
      },
      include: {
        orderService: {
          include: {
            client: {
              select: {
                id: true,
                name: true,
                documento: true,
              },
            },
          },
        },
        payments: {
          orderBy: { paidAt: 'desc' },
        },
      },
    });

    if (!invoice) {
      return res.status(404).json({ error: 'Fatura não encontrada' });
    }

    return res.json({
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      orderServiceId: invoice.orderServiceId,
      orderService: invoice.orderService ? {
        id: invoice.orderService.id,
        number: invoice.orderService.number,
        client: invoice.orderService.client ? {
          id: invoice.orderService.client.id,
          name: invoice.orderService.client.name,
          documento: invoice.orderService.client.documento,
        } : null,
      } : null,
      subtotal: invoice.subtotal,
      expensesTotal: invoice.expensesTotal,
      discount: invoice.discount,
      taxRate: invoice.taxRate,
      taxAmount: invoice.taxAmount,
      total: invoice.total,
      amountPaid: invoice.amountPaid,
      status: invoice.status,
      paymentMethod: invoice.paymentMethod,
      dueDate: invoice.dueDate,
      paidAt: invoice.paidAt,
      nfeNumber: invoice.nfeNumber,
      nfeStatus: invoice.nfeStatus,
      nfeKey: invoice.nfeKey,
      danfeUrl: invoice.danfeUrl,
      protocolNumber: invoice.protocolNumber,
      pixQrCode: invoice.pixQrCode,
      pixUrl: invoice.pixUrl,
      createdAt: invoice.createdAt,
      updatedAt: invoice.updatedAt,
      payments: invoice.payments.map((p) => ({
        id: p.id,
        amount: p.amount,
        method: p.method,
        paidAt: p.paidAt,
      })),
    });
  } catch (error) {
    console.error('Erro ao buscar fatura:', error);
    return res.status(500).json({
      error: 'Erro ao buscar fatura',
      details: error instanceof Error ? error.message : 'Erro desconhecido',
    });
  }
}

/**
 * GET /invoices
 * Lista todas as faturas com filtros opcionais
 */
export async function getInvoices(req, res) {
  try {
    const tenantId = req.user?.tenantId;
    const { status, clientId, page = 0, limit = 10 } = req.query;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // Monta filtros
    const where = {
      orderService: { tenantId } // ✅ Filtrar por tenant
    };

    if (status) where.status = status;
    if (clientId) where.orderService.client = { id: parseInt(clientId) };

    // Busca faturas com paginação
    const [data, total] = await Promise.all([
      prisma.invoice.findMany({
        where,
        include: {
          orderService: {
            include: {
              client: {
                select: { name: true },
              },
            },
          },
        },
        skip: parseInt(page) * parseInt(limit),
        take: parseInt(limit),
        orderBy: { createdAt: 'desc' },
      }),
      prisma.invoice.count({ where }),
    ]);

    return res.json({
      data: data.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        client: inv.orderService?.client?.name || '-',
        amount: inv.total,
        amountPaid: inv.amountPaid,
        dueDate: inv.dueDate,
        status: inv.status,
        nfeStatus: inv.nfeStatus,
        daysSinceDue:
          inv.dueDate && new Date(inv.dueDate) < new Date()
            ? Math.floor(
              (new Date().getTime() - new Date(inv.dueDate).getTime()) /
              (1000 * 60 * 60 * 24)
            )
            : 0,
      })),
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(total / parseInt(limit)),
      },
    });
  } catch (error) {
    console.error('Erro ao listar faturas:', error);
    return res.status(500).json({
      error: 'Erro ao listar faturas',
      details: error instanceof Error ? error.message : 'Erro desconhecido',
    });
  }
}

/**
 * GET /ar/dashboard
 * Dashboard com KPIs e estatísticas
 */
export async function getDashboard(req, res) {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const sevenDaysFromNow = new Date(today);
    sevenDaysFromNow.setDate(sevenDaysFromNow.getDate() + 7);

    // ✅ Busca faturas do tenant
    const invoices = await prisma.invoice.findMany({
      where: {
        orderService: { tenantId }
      },
      include: {
        orderService: {
          include: {
            client: { select: { name: true } },
          },
        },
        payments: true,
      },
    });

    // Calcula estatísticas
    const summary = {
      totalOpen: 0,
      totalDue: 0,
      totalUpcoming: 0,
      totalPaid: 0,
      amountOpen: 0,
      amountDue: 0,
      amountUpcoming: 0,
      amountPaid: 0,
      dsoCalculation: 0,
    };

    const paidInvoices = [];

    invoices.forEach((inv) => {
      const remaining = inv.total - inv.amountPaid;

      // Classifica por status
      if (inv.status === 'paga') {
        summary.totalPaid++;
        summary.amountPaid += inv.total;
        if (inv.paidAt) paidInvoices.push(inv);
      } else if (inv.status === 'vencida' || (inv.dueDate && new Date(inv.dueDate) < today)) {
        summary.totalDue++;
        summary.amountDue += remaining;
      } else if (inv.dueDate && new Date(inv.dueDate) <= sevenDaysFromNow) {
        summary.totalUpcoming++;
        summary.amountUpcoming += remaining;
      } else if (remaining > 0) {
        summary.totalOpen++;
        summary.amountOpen += remaining;
      }
    });

    // Calcula DSO (prazo médio de recebimento)
    if (paidInvoices.length > 0) {
      const totalDays = paidInvoices.reduce((acc, inv) => {
        const createdDate = new Date(inv.createdAt);
        const paidDate = new Date(inv.paidAt || new Date());
        const daysDiff = Math.floor(
          (paidDate.getTime() - createdDate.getTime()) / (1000 * 60 * 60 * 24)
        );
        return acc + daysDiff;
      }, 0);

      summary.dsoCalculation = Math.round(totalDays / paidInvoices.length);
    }

    return res.json({
      summary,
      invoices: invoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        client: inv.orderService?.client?.name || 'Cliente não informado',
        amount: inv.total,
        amountPaid: inv.amountPaid,
        dueDate: inv.dueDate,
        status: inv.status,
        nfeStatus: inv.nfeStatus,
        daysSinceDue:
          inv.dueDate && new Date(inv.dueDate) < today
            ? Math.floor((today.getTime() - new Date(inv.dueDate).getTime()) / (1000 * 60 * 60 * 24))
            : 0,
      })),
    });
  } catch (error) {
    console.error('Erro ao buscar dashboard:', error);
    return res.status(500).json({
      error: 'Erro ao buscar dashboard',
      details: error instanceof Error ? error.message : 'Erro desconhecido',
    });
  }
}

/**
 * POST /invoices
 * Cria uma nova fatura
 */
export async function createInvoice(req, res) {
  try {
    const tenantId = req.user?.tenantId;
    const {
      orderServiceId,
      subtotal,
      expensesTotal,
      discount,
      taxRate,
      taxAmount,
      total,
      paymentMethod,
      dueDate,
    } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // Valida
    if (!orderServiceId || !total) {
      return res.status(400).json({
        error: 'Dados inválidos: orderServiceId e total são obrigatórios',
      });
    }

    // ✅ Verifica se a OS existe e pertence ao tenant
    const orderService = await prisma.orderService.findFirst({
      where: {
        id: orderServiceId,
        tenantId
      }
    });

    if (!orderService) {
      return res.status(404).json({
        error: 'Ordem de serviço não encontrada',
      });
    }

    // Gera número da fatura
    const lastInvoice = await prisma.invoice.findFirst({
      where: { orderService: { tenantId } },
      orderBy: { id: 'desc' },
    });

    const invoiceNumber = `FAT-${String((lastInvoice?.id || 0) + 1).padStart(6, '0')}`;

    // Cria a fatura
    const invoice = await prisma.invoice.create({
      data: {
        invoiceNumber,
        orderServiceId,
        subtotal: subtotal || 0,
        expensesTotal: expensesTotal || 0,
        discount: discount || 0,
        taxRate: taxRate || 0,
        taxAmount: taxAmount || 0,
        total,
        paymentMethod: paymentMethod || null,
        dueDate: dueDate ? new Date(dueDate) : null,
        status: 'rascunho',
        amountPaid: 0,
      },
    });

    return res.status(201).json({
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      status: invoice.status,
      total: invoice.total,
      createdAt: invoice.createdAt,
      message: 'Fatura criada com sucesso',
    });
  } catch (error) {
    console.error('Erro ao criar fatura:', error);
    return res.status(500).json({
      error: 'Erro ao criar fatura',
      details: error instanceof Error ? error.message : 'Erro desconhecido',
    });
  }
}

/**
 * POST /pix/:invoiceId/qrcode
 * Gera QR Code PIX para a fatura
 */
export async function generatePixQrCode(req, res) {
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

    if (!invoice) {
      return res.status(404).json({ error: 'Fatura não encontrada' });
    }

    if (invoice.status === 'paga' || invoice.status === 'cancelada') {
      return res.status(400).json({ error: 'Não é possível gerar PIX para essa fatura' });
    }

    // Aqui você integraria com um serviço de PIX real
    const qrCodeBase64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const copyPaste = '00020126580014br.gov.bcb.pix0136xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx520400005303986540510.005802BR5913EMPRESA LTDA6009SAO PAULO62230503***63041D3D';

    // Atualiza a fatura
    await prisma.invoice.update({
      where: { id: parseInt(invoiceId) },
      data: {
        pixQrCode: qrCodeBase64,
        pixUrl: 'https://api.seu-sistema.com/pix/qr/abc123.png',
        status: 'emitida',
      },
    });

    return res.json({
      qrCode: qrCodeBase64,
      copyPaste,
      amount: invoice.total,
      pixUrl: 'https://api.seu-sistema.com/pix/qr/abc123.png',
    });
  } catch (error) {
    console.error('Erro ao gerar PIX:', error);
    return res.status(500).json({
      error: 'Erro ao gerar PIX',
      details: error instanceof Error ? error.message : 'Erro desconhecido',
    });
  }
}

/**
 * POST /nfe/:invoiceId/emit
 * Emite NFe
 */
export async function emitNFe(req, res) {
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
          },
        },
      },
    });

    if (!invoice) {
      return res.status(404).json({ error: 'Fatura não encontrada' });
    }

    if (invoice.nfeStatus === 'autorizado' || invoice.status === 'cancelada') {
      return res.status(400).json({ error: 'Não é possível emitir NFe para essa fatura' });
    }

    // Aqui você integraria com serviço de NFe real
    const nfeNumber = '123456';
    const nfeKey = '35250211234567000123550010000000011234567890';
    const danfeUrl = 'https://api.seu-sistema.com/danfe/123456.pdf';
    const protocolNumber = '135250000001234567890123456789012345678901234';

    // Atualiza a fatura
    const updatedInvoice = await prisma.invoice.update({
      where: { id: parseInt(invoiceId) },
      data: {
        nfeNumber,
        nfeStatus: 'autorizado',
        nfeKey,
        danfeUrl,
        protocolNumber,
        status: 'emitida',
      },
      include: {
        orderService: {
          include: {
            client: true,
          },
        },
      },
    });

    return res.json({
      invoice: {
        id: updatedInvoice.id,
        invoiceNumber: updatedInvoice.invoiceNumber,
        nfeNumber: updatedInvoice.nfeNumber,
        nfeStatus: updatedInvoice.nfeStatus,
        nfeKey: updatedInvoice.nfeKey,
        danfeUrl: updatedInvoice.danfeUrl,
        protocolNumber: updatedInvoice.protocolNumber,
      },
      message: 'NFe emitida com sucesso',
    });
  } catch (error) {
    console.error('Erro ao emitir NFe:', error);
    return res.status(500).json({
      error: 'Erro ao emitir NFe',
      details: error instanceof Error ? error.message : 'Erro desconhecido',
    });
  }
}

/**
 * POST /ar/:invoiceId/payment
 * Registra um pagamento
 */
export async function recordPayment(req, res) {
  try {
    const tenantId = req.user?.tenantId;
    const { invoiceId } = req.params;
    const { amountPaid, paymentMethod } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!amountPaid || amountPaid <= 0) {
      return res.status(400).json({
        error: 'Valor de pagamento inválido',
      });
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

    // Valida se pode pagar
    const remaining = invoice.total - invoice.amountPaid;
    if (amountPaid > remaining) {
      return res.status(400).json({
        error: `Valor de pagamento não pode ser maior que o saldo de R$ ${remaining.toFixed(2)}`,
      });
    }

    // Cria registro de pagamento
    const payment = await prisma.payment.create({
      data: {
        invoiceId: parseInt(invoiceId),
        amount: amountPaid,
        method: paymentMethod || 'PIX',
      },
    });

    // Atualiza a fatura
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
        paidAt: newAmountPaid >= invoice.total ? new Date() : invoice.paidAt,
      },
    });

    return res.json({
      invoice: {
        id: updatedInvoice.id,
        invoiceNumber: updatedInvoice.invoiceNumber,
        total: updatedInvoice.total,
        amountPaid: updatedInvoice.amountPaid,
        status: updatedInvoice.status,
        paidAt: updatedInvoice.paidAt,
      },
      payment: {
        id: payment.id,
        amount: payment.amount,
        method: payment.method,
        paidAt: payment.paidAt,
      },
      message: 'Pagamento registrado com sucesso',
    });
  } catch (error) {
    console.error('Erro ao registrar pagamento:', error);
    return res.status(500).json({
      error: 'Erro ao registrar pagamento',
      details: error instanceof Error ? error.message : 'Erro desconhecido',
    });
  }
}
