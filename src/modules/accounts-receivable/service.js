const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

class ARService {
  async getARDashboard() {
    console.log('📊 [AR] Carregando dashboard...');
    
    const invoices = await prisma.invoice.findMany({
      include: {
        orderService: {
          include: { client: true },
        },
      },
      orderBy: { dueDate: 'asc' },
    });

    const now = new Date();
    
    const stats = {
      totalOpen: 0,
      totalDue: 0,
      totalUpcoming: 0,
      totalPaid: 0,
      totalCancelled: 0,
      amountOpen: 0,
      amountDue: 0,
      amountUpcoming: 0,
      amountPaid: 0,
      dsoCalculation: 0,
    };

    invoices.forEach((inv) => {
      if (inv.status === 'cancelada') {
        stats.totalCancelled++;
      } else if (inv.amountPaid >= inv.total) {
        stats.totalPaid++;
        stats.amountPaid += inv.total;
      } else if (inv.dueDate && inv.dueDate < now) {
        stats.totalDue++;
        stats.amountDue += inv.total - inv.amountPaid;
      } else if (inv.dueDate && inv.dueDate > now) {
        stats.totalUpcoming++;
        stats.amountUpcoming += inv.total - inv.amountPaid;
      } else {
        stats.totalOpen++;
        stats.amountOpen += inv.total - inv.amountPaid;
      }
    });

    // DSO (Days Sales Outstanding)
    const totalRecordsSample = invoices.filter(i => i.amountPaid > 0).length;
    if (totalRecordsSample > 0) {
      const totalDaysOutstanding = invoices.reduce((acc, inv) => {
        if (inv.paidAt && inv.createdAt) {
          const days = Math.floor((inv.paidAt - inv.createdAt) / (1000 * 60 * 60 * 24));
          return acc + days;
        }
        return acc;
      }, 0);
      stats.dsoCalculation = Math.round(totalDaysOutstanding / totalRecordsSample);
    }

    return {
      summary: stats,
      invoices: invoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        client: inv.orderService?.client?.name,
        amount: inv.total,
        amountPaid: inv.amountPaid,
        dueDate: inv.dueDate,
        status: inv.status,
        daysSinceDue: inv.dueDate ? Math.floor((now - inv.dueDate) / (1000 * 60 * 60 * 24)) : null,
      })),
    };
  }

  async getAgingReport() {
    console.log('📋 [AR] Gerando Aging Report...');
    
    const invoices = await prisma.invoice.findMany({
      where: { status: { not: 'cancelada' } },
      include: { orderService: { include: { client: true } } },
    });

    const now = new Date();
    const aging = {
      current: [],
      days30: [],
      days60: [],
      days90: [],
      days90plus: [],
    };

    invoices.forEach((inv) => {
      if (!inv.dueDate || inv.amountPaid >= inv.total) return;
      
      const daysDue = Math.floor((now - inv.dueDate) / (1000 * 60 * 60 * 24));
      const item = {
        invoiceNumber: inv.invoiceNumber,
        client: inv.orderService?.client?.name,
        amount: inv.total - inv.amountPaid,
      };

      if (daysDue <= 0) aging.current.push(item);
      else if (daysDue <= 30) aging.days30.push(item);
      else if (daysDue <= 60) aging.days60.push(item);
      else if (daysDue <= 90) aging.days90.push(item);
      else aging.days90plus.push(item);
    });

    return aging;
  }

  async recordPayment(invoiceId, amountPaid, paymentMethod) {
    console.log(`💰 [AR] Registrando pagamento para invoice ${invoiceId}...`);
    
    const invoice = await prisma.invoice.findUnique({
      where: { id: parseInt(invoiceId) },
    });

    if (!invoice) throw new Error('Invoice não encontrada');

    const updated = await prisma.invoice.update({
      where: { id: parseInt(invoiceId) },
      data: {
        amountPaid: invoice.amountPaid + amountPaid,
        paidAt: new Date(),
        status: invoice.amountPaid + amountPaid >= invoice.total ? 'paga' : 'pago_parcial',
      },
    });

    return {
      success: true,
      invoice: updated,
      message: '✅ Pagamento registrado com sucesso',
    };
  }
}

module.exports = new ARService();