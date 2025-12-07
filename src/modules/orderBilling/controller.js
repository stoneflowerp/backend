// controllers/billingController.js

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

/**
 * GET /orders/:id/billing
 * Retorna informações de faturamento de uma OS
 */
exports.getOrderBilling = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const orderId = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se order pertence ao tenant
    const order = await prisma.orderService.findFirst({
      where: { id: orderId, tenantId },
      include: {
        client: { select: { id: true, name: true } },
        serviceItems: { include: { service: true } }
      }
    });

    if (!order) {
      return res.status(404).json({ error: 'OS não encontrada' });
    }

    // ✅ Buscar faturas e pagamentos da OS do tenant
    const [invoices, payments] = await Promise.all([
      prisma.orderInvoice.findMany({
        where: { orderId, orderService: { tenantId } },
        orderBy: { issueDate: 'desc' }
      }),
      prisma.orderPayment.findMany({
        where: { orderId, orderService: { tenantId } },
        orderBy: { paidAt: 'desc' }
      })
    ]);

    // Calcular totalizações
    const totalInvoiced = invoices.reduce((s, i) => s + (i.amount || 0), 0);
    const totalPaid = payments.reduce((s, p) => s + (p.amount || 0), 0);
    const balance = totalInvoiced - totalPaid;

    // Calcular total de serviços
    const serviceTotal = order.serviceItems.reduce(
      (sum, item) => sum + (item.totalPrice || 0),
      0
    );

    res.json({
      order: {
        id: order.id,
        number: order.number,
        physicalNumber: order.physicalNumber,
        client: order.client?.name,
        billingValue: order.billingValue,
        serviceTotal,
        status: order.status,
        createdAt: order.createdAt,
        finishedAt: order.finishedAt
      },
      invoices: invoices.map(inv => ({
        id: inv.id,
        amount: parseFloat(inv.amount?.toFixed(2) || 0),
        issueDate: inv.issueDate,
        hasNf: inv.hasNf,
        nfNumber: inv.nfNumber,
        nfType: inv.nfType,
        notes: inv.notes,
        createdAt: inv.createdAt
      })),
      payments: payments.map(pay => ({
        id: pay.id,
        amount: parseFloat(pay.amount?.toFixed(2) || 0),
        paidAt: pay.paidAt,
        method: pay.method,
        notes: pay.notes,
        createdAt: pay.createdAt
      })),
      summary: {
        totalInvoiced: parseFloat(totalInvoiced.toFixed(2)),
        totalPaid: parseFloat(totalPaid.toFixed(2)),
        balance: parseFloat(balance.toFixed(2)),
        status: balance === 0 ? 'quitado' : balance > 0 ? 'aberto' : 'overpaid'
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      error: 'Erro ao buscar financeiro da OS',
      details: err.message
    });
  }
};

/**
 * POST /orders/:id/invoices
 * Cria faturamento para uma OS
 */
exports.createOrderInvoice = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    const orderId = Number(req.params.id);
    const { amount, issueDate, hasNf, nfNumber, nfType, notes } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!amount || Number(amount) <= 0) {
      return res.status(400).json({
        error: 'Valor do faturamento é obrigatório e deve ser positivo'
      });
    }

    // ✅ Verificar se order pertence ao tenant
    const order = await prisma.orderService.findFirst({
      where: { id: orderId, tenantId },
      include: { client: { select: { name: true } } }
    });

    if (!order) {
      return res.status(404).json({ error: 'OS não encontrada' });
    }

    // Validar NF se foi marcada como emitida
    if (hasNf && !nfNumber) {
      return res.status(400).json({
        error: 'Se marcou como com NF, informe o número da NF'
      });
    }

    // Verificar duplicação de NF
    if (nfNumber) {
      const existingNf = await prisma.orderInvoice.findFirst({
        where: {
          nfNumber,
          orderService: { tenantId }
        }
      });

      if (existingNf && existingNf.id !== undefined) {
        return res.status(409).json({
          error: 'Já existe uma fatura com este número de NF'
        });
      }
    }

    const invoice = await prisma.orderInvoice.create({
      data: {
        orderId,
        amount: Number(amount),
        issueDate: issueDate ? new Date(issueDate) : new Date(),
        hasNf: !!hasNf,
        nfNumber: nfNumber || null,
        nfType: nfType || null,
        notes: notes || null,
        registeredBy: userId,
        createdAt: new Date()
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

    res.status(201).json({
      message: 'Faturamento registrado com sucesso',
      invoice: {
        id: invoice.id,
        orderId: invoice.orderId,
        amount: parseFloat(invoice.amount?.toFixed(2) || 0),
        issueDate: invoice.issueDate,
        hasNf: invoice.hasNf,
        nfNumber: invoice.nfNumber,
        nfType: invoice.nfType,
        notes: invoice.notes,
        registeredBy: invoice.registeredBy,
        createdAt: invoice.createdAt
      }
    });
  } catch (err) {
    console.error(err);
    res.status(400).json({
      error: 'Erro ao lançar faturamento',
      details: err.message
    });
  }
};

/**
 * POST /orders/:id/payments
 * Registra pagamento de uma OS
 */
exports.createOrderPayment = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    const orderId = Number(req.params.id);
    const { amount, paidAt, method, notes } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!amount || Number(amount) <= 0) {
      return res.status(400).json({
        error: 'Valor do recebimento é obrigatório e deve ser positivo'
      });
    }

    // ✅ Verificar se order pertence ao tenant
    const order = await prisma.orderService.findFirst({
      where: { id: orderId, tenantId },
      include: { client: { select: { name: true } } }
    });

    if (!order) {
      return res.status(404).json({ error: 'OS não encontrada' });
    }

    // Calcular saldo anterior - ✅ Filtrar por tenant
    const invoices = await prisma.orderInvoice.findMany({
      where: {
        orderId,
        orderService: { tenantId }
      }
    });

    const payments = await prisma.orderPayment.findMany({
      where: {
        orderId,
        orderService: { tenantId }
      }
    });

    const totalInvoiced = invoices.reduce((s, i) => s + (i.amount || 0), 0);
    const totalPaid = payments.reduce((s, p) => s + (p.amount || 0), 0);
    const balance = totalInvoiced - totalPaid;

    // ✅ Validar se não vai ultrapassar o faturado
    if (Number(amount) > balance) {
      return res.status(400).json({
        error: `Valor do pagamento não pode ser maior que o saldo aberto de R$ ${balance.toFixed(2)}`,
        balance,
        totalInvoiced,
        totalPaid
      });
    }

    const payment = await prisma.orderPayment.create({
      data: {
        orderId,
        amount: Number(amount),
        paidAt: paidAt ? new Date(paidAt) : new Date(),
        method: method || 'NAO_INFORMADO',
        notes: notes || null,
        registeredBy: userId,
        createdAt: new Date()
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

    res.status(201).json({
      message: 'Recebimento registrado com sucesso',
      payment: {
        id: payment.id,
        orderId: payment.orderId,
        amount: parseFloat(payment.amount?.toFixed(2) || 0),
        paidAt: payment.paidAt,
        method: payment.method,
        notes: payment.notes,
        registeredBy: payment.registeredBy,
        createdAt: payment.createdAt
      },
      newBalance: parseFloat((balance - Number(amount)).toFixed(2))
    });
  } catch (err) {
    console.error(err);
    res.status(400).json({
      error: 'Erro ao registrar recebimento',
      details: err.message
    });
  }
};

/**
 * PUT /orders/:id/invoices/:invoiceId
 * Atualiza uma fatura
 */
exports.updateOrderInvoice = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { id: orderId, invoiceId } = req.params;
    const { amount, issueDate, hasNf, nfNumber, nfType, notes } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se order pertence ao tenant
    const order = await prisma.orderService.findFirst({
      where: { id: Number(orderId), tenantId }
    });

    if (!order) {
      return res.status(404).json({ error: 'OS não encontrada' });
    }

    const invoice = await prisma.orderInvoice.findFirst({
      where: {
        id: Number(invoiceId),
        orderId: Number(orderId)
      }
    });

    if (!invoice) {
      return res.status(404).json({ error: 'Fatura não encontrada' });
    }

    const updateData = {};
    if (amount !== undefined) updateData.amount = Number(amount);
    if (issueDate !== undefined) updateData.issueDate = new Date(issueDate);
    if (hasNf !== undefined) updateData.hasNf = !!hasNf;
    if (nfNumber !== undefined) updateData.nfNumber = nfNumber || null;
    if (nfType !== undefined) updateData.nfType = nfType || null;
    if (notes !== undefined) updateData.notes = notes || null;

    const updated = await prisma.orderInvoice.update({
      where: { id: Number(invoiceId) },
      data: updateData
    });

    res.json({
      message: 'Fatura atualizada com sucesso',
      invoice: {
        id: updated.id,
        orderId: updated.orderId,
        amount: parseFloat(updated.amount?.toFixed(2) || 0),
        issueDate: updated.issueDate,
        hasNf: updated.hasNf,
        nfNumber: updated.nfNumber,
        nfType: updated.nfType,
        notes: updated.notes
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      error: 'Erro ao atualizar fatura',
      details: err.message
    });
  }
};

/**
 * GET /orders/:id/invoices/:invoiceId
 * Retorna uma fatura específica
 */
exports.getOrderInvoice = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { id: orderId, invoiceId } = req.params;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se order pertence ao tenant
    const order = await prisma.orderService.findFirst({
      where: { id: Number(orderId), tenantId }
    });

    if (!order) {
      return res.status(404).json({ error: 'OS não encontrada' });
    }

    const invoice = await prisma.orderInvoice.findFirst({
      where: {
        id: Number(invoiceId),
        orderId: Number(orderId)
      }
    });

    if (!invoice) {
      return res.status(404).json({ error: 'Fatura não encontrada' });
    }

    res.json({
      id: invoice.id,
      orderId: invoice.orderId,
      amount: parseFloat(invoice.amount?.toFixed(2) || 0),
      issueDate: invoice.issueDate,
      hasNf: invoice.hasNf,
      nfNumber: invoice.nfNumber,
      nfType: invoice.nfType,
      notes: invoice.notes,
      createdAt: invoice.createdAt
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao buscar fatura' });
  }
};

/**
 * DELETE /orders/:id/invoices/:invoiceId
 * Deleta uma fatura
 */
exports.deleteOrderInvoice = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { id: orderId, invoiceId } = req.params;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!['ADMIN', 'TENANT_ADMIN', 'FINANCEIRO'].includes(req.user?.role)) {
      return res.status(403).json({ error: 'Acesso negado' });
    }

    // ✅ Verificar se order pertence ao tenant
    const order = await prisma.orderService.findFirst({
      where: { id: Number(orderId), tenantId }
    });

    if (!order) {
      return res.status(404).json({ error: 'OS não encontrada' });
    }

    const invoice = await prisma.orderInvoice.findFirst({
      where: {
        id: Number(invoiceId),
        orderId: Number(orderId)
      }
    });

    if (!invoice) {
      return res.status(404).json({ error: 'Fatura não encontrada' });
    }

    // Verificar se há pagamentos associados
    const payments = await prisma.orderPayment.count({
      where: { orderId: Number(orderId) }
    });

    if (payments > 0) {
      return res.status(400).json({
        error: 'Não é possível deletar fatura com pagamentos associados'
      });
    }

    await prisma.orderInvoice.delete({
      where: { id: Number(invoiceId) }
    });

    res.json({ success: true, message: 'Fatura deletada com sucesso' });
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
};

/**
 * DELETE /orders/:id/payments/:paymentId
 * Deleta um pagamento
 */
exports.deleteOrderPayment = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { id: orderId, paymentId } = req.params;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!['ADMIN', 'TENANT_ADMIN', 'FINANCEIRO'].includes(req.user?.role)) {
      return res.status(403).json({ error: 'Acesso negado' });
    }

    // ✅ Verificar se order pertence ao tenant
    const order = await prisma.orderService.findFirst({
      where: { id: Number(orderId), tenantId }
    });

    if (!order) {
      return res.status(404).json({ error: 'OS não encontrada' });
    }

    const payment = await prisma.orderPayment.findFirst({
      where: {
        id: Number(paymentId),
        orderId: Number(orderId)
      }
    });

    if (!payment) {
      return res.status(404).json({ error: 'Pagamento não encontrado' });
    }

    await prisma.orderPayment.delete({
      where: { id: Number(paymentId) }
    });

    res.json({ success: true, message: 'Pagamento deletado com sucesso' });
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
};

/**
 * GET /billing/summary
 * Resumo de faturamento do tenant
 */
exports.getBillingSummary = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { startDate, endDate } = req.query;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const whereClause = { orderService: { tenantId } };

    if (startDate || endDate) {
      whereClause.createdAt = {};
      if (startDate) {
        whereClause.createdAt.gte = new Date(startDate);
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        whereClause.createdAt.lte = end;
      }
    }

    const [invoices, payments] = await Promise.all([
      prisma.orderInvoice.findMany({
        where: whereClause,
        include: {
          orderService: {
            select: {
              id: true,
              number: true,
              client: { select: { name: true } }
            }
          }
        }
      }),
      prisma.orderPayment.findMany({
        where: whereClause,
        include: {
          orderService: {
            select: {
              id: true,
              number: true
            }
          }
        }
      })
    ]);

    const totalInvoiced = invoices.reduce((s, i) => s + (i.amount || 0), 0);
    const totalPaid = payments.reduce((s, p) => s + (p.amount || 0), 0);
    const totalBalance = totalInvoiced - totalPaid;

    // Agrupar por ordem
    const byOrderMap = {};
    invoices.forEach(inv => {
      if (!byOrderMap[inv.orderId]) {
        byOrderMap[inv.orderId] = {
          orderId: inv.orderId,
          orderNumber: inv.orderService?.number,
          client: inv.orderService?.client?.name,
          invoiced: 0,
          paid: 0
        };
      }
      byOrderMap[inv.orderId].invoiced += inv.amount || 0;
    });

    payments.forEach(pay => {
      if (byOrderMap[pay.orderId]) {
        byOrderMap[pay.orderId].paid += pay.amount || 0;
      }
    });

    // Calcular saldo por ordem
    Object.keys(byOrderMap).forEach(orderId => {
      byOrderMap[orderId].balance =
        byOrderMap[orderId].invoiced - byOrderMap[orderId].paid;
    });

    res.json({
      period: {
        startDate: startDate || null,
        endDate: endDate || null
      },
      summary: {
        totalInvoiced: parseFloat(totalInvoiced.toFixed(2)),
        totalPaid: parseFloat(totalPaid.toFixed(2)),
        totalBalance: parseFloat(totalBalance.toFixed(2)),
        invoiceCount: invoices.length,
        paymentCount: payments.length,
        averageInvoice:
          invoices.length > 0
            ? parseFloat((totalInvoiced / invoices.length).toFixed(2))
            : 0,
        status:
          totalBalance === 0
            ? 'quitado'
            : totalBalance > 0
            ? 'aberto'
            : 'overpaid'
      },
      byOrder: Object.values(byOrderMap).map(order => ({
        ...order,
        invoiced: parseFloat(order.invoiced.toFixed(2)),
        paid: parseFloat(order.paid.toFixed(2)),
        balance: parseFloat(order.balance.toFixed(2))
      }))
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      error: 'Erro ao gerar resumo de faturamento',
      details: err.message
    });
  }
};

/**
 * GET /billing/detailed-report
 * Relatório detalhado de faturamento
 */
exports.getDetailedBillingReport = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { startDate, endDate, status } = req.query;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const whereClause = { orderService: { tenantId } };

    if (startDate || endDate) {
      whereClause.createdAt = {};
      if (startDate) {
        whereClause.createdAt.gte = new Date(startDate);
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        whereClause.createdAt.lte = end;
      }
    }

    const invoices = await prisma.orderInvoice.findMany({
      where: whereClause,
      include: {
        orderService: {
          select: {
            id: true,
            number: true,
            client: { select: { name: true } }
          }
        }
      },
      orderBy: { issueDate: 'desc' }
    });

    const payments = await prisma.orderPayment.findMany({
      where: whereClause,
      orderBy: { paidAt: 'desc' }
    });

    // Agrupar com status
    const report = invoices.map(inv => {
      const orderPayments = payments.filter(p => p.orderId === inv.orderId);
      const orderInvoices = invoices.filter(i => i.orderId === inv.orderId);
      const totalInv = orderInvoices.reduce((s, i) => s + (i.amount || 0), 0);
      const totalPay = orderPayments.reduce((s, p) => s + (p.amount || 0), 0);
      const balance = totalInv - totalPay;

      return {
        invoiceId: inv.id,
        invoiceAmount: parseFloat((inv.amount || 0).toFixed(2)),
        issueDate: inv.issueDate,
        nfNumber: inv.nfNumber,
        orderId: inv.orderId,
        orderNumber: inv.orderService?.number,
        client: inv.orderService?.client?.name,
        orderTotal: parseFloat(totalInv.toFixed(2)),
        orderPaid: parseFloat(totalPay.toFixed(2)),
        orderBalance: parseFloat(balance.toFixed(2)),
        status: balance === 0 ? 'quitado' : balance > 0 ? 'aberto' : 'overpaid'
      };
    });

    // Filtrar por status se fornecido
    const filtered =
      status && status !== 'todos'
        ? report.filter(r => r.status === status)
        : report;

    res.json({
      period: {
        startDate: startDate || null,
        endDate: endDate || null
      },
      total: filtered.length,
      report: filtered
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      error: 'Erro ao gerar relatório detalhado',
      details: err.message
    });
  }
};
