// controllers/orderBillingController.js

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

/**
 * GET /orders/billing/summary
 * Resumo financeiro de todas as OS do tenant
 */
exports.getOrdersBillingSummary = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { startDate, endDate } = req.query;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const whereInvoices = {
      order: { tenantId }, // 🔑 OrderService.tenantId
    };

    if (startDate || endDate) {
      whereInvoices.issueDate = {};
      if (startDate) {
        whereInvoices.issueDate.gte = new Date(startDate);
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        whereInvoices.issueDate.lte = end;
      }
    }

    const [invoices, payments] = await Promise.all([
      prisma.orderInvoice.findMany({
        where: whereInvoices,
        include: {
          order: {
            select: {
              id: true,
              number: true,
              client: { select: { name: true } },
            },
          },
        },
      }),
      prisma.orderPayment.findMany({
        where: {
          order: {
            tenantId, // 🔑 OrderService.tenantId
          },
        },
        include: {
          order: {
            select: {
              id: true,
              number: true,
            },
          },
        },
      }),
    ]);

    const totalInvoiced = invoices.reduce((sum, i) => sum + i.amount, 0);
    const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
    const balance = totalInvoiced - totalPaid;

    const byOrder = {};
    invoices.forEach((inv) => {
      if (!byOrder[inv.orderId]) {
        byOrder[inv.orderId] = {
          orderId: inv.orderId,
          orderNumber: inv.order?.number,
          client: inv.order?.client?.name,
          invoiced: 0,
          paid: 0,
        };
      }
      byOrder[inv.orderId].invoiced += inv.amount;
    });

    payments.forEach((pay) => {
      if (byOrder[pay.orderId]) {
        byOrder[pay.orderId].paid += pay.amount;
      }
    });

    Object.keys(byOrder).forEach((orderId) => {
      byOrder[orderId].balance =
        byOrder[orderId].invoiced - byOrder[orderId].paid;
    });

    res.json({
      period: {
        startDate: startDate || null,
        endDate: endDate || null,
      },
      summary: {
        totalInvoiced,
        totalPaid,
        balance,
        invoiceCount: invoices.length,
        paymentCount: payments.length,
        status:
          balance === 0 ? 'quitado' : balance > 0 ? 'aberto' : 'overpaid',
      },
      byOrder: Object.values(byOrder),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      error: 'Erro ao obter resumo financeiro das OS',
      details: err.message,
    });
  }
};

/**
 * GET /orders/billing/pending
 * Ordens pendentes de faturamento
 */
exports.getPendingBilling = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const orders = await prisma.orderService.findMany({
      where: {
        tenantId,
        status: 'FINISHED',
        invoices: { none: {} },
      },
      include: {
        client: { select: { name: true } },
        serviceItems: {
          include: { service: true },
        },
      },
    });

    res.json({
      total: orders.length,
      orders: orders.map((order) => {
        const serviceTotal = order.serviceItems.reduce(
          (sum, item) => sum + (item.totalPrice || 0),
          0
        );

        return {
          id: order.id,
          number: order.number,
          client: order.client?.name,
          serviceTotal,
          billingValue: order.billingValue,
          finishedAt: order.finishedAt,
        };
      }),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      error: 'Erro ao listar pending billing',
      details: err.message,
    });
  }
};
