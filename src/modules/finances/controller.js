// controllers/invoiceController.js

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const pdfkit = require('pdfkit');
const fs = require('fs');
const path = require('path');

// ============== HELPER FUNCTIONS ==============

/**
 * Formata valor em moeda brasileira
 */
function formatCurrency(value) {
  return new Intl.NumberFormat('pt-BR', { 
    style: 'currency', 
    currency: 'BRL' 
  }).format(value);
}

// ============== EXPORTS ==============

/**
 * POST /invoices/generate
 * Gera invoice de uma OS
 */
exports.generateInvoice = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { orderId } = req.params;
    const { taxRate = 15, discount = 0, paymentMethod = 'PIX', dueDate } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se ordem pertence ao tenant
    const order = await prisma.orderService.findFirst({
      where: {
        id: Number(orderId),
        tenantId
      },
      include: {
        serviceItems: { include: { service: true } },
        expenses: true
      }
    });

    if (!order) {
      return res.status(404).json({ error: 'OS não encontrada' });
    }

    // Calcular subtotal dos serviços
    const subtotal = order.serviceItems.reduce((acc, si) => {
      const lineTotal = si.totalPrice ?? (si.unitPrice * si.quantity) ?? 0;
      return acc + lineTotal;
    }, 0);

    // Calcular despesas aprovadas
    const totalExpenses = order.expenses
      .filter(e => e.approved)
      .reduce((acc, e) => acc + e.amount, 0);

    // Total bruto (serviços + despesas)
    const bruto = subtotal + totalExpenses;

    // Calcular imposto
    const taxAmount = (bruto * taxRate) / 100;

    // Valor final
    const total = bruto + taxAmount - (discount || 0);

    // ✅ Verificar se já existe invoice para essa OS
    const existingInvoice = await prisma.invoice.findFirst({
      where: { orderServiceId: order.id }
    });

    if (existingInvoice) {
      return res.status(400).json({ 
        error: 'Já existe uma fatura para esta OS' 
      });
    }

    // Criar a invoice
    const invoice = await prisma.invoice.create({
      data: {
        orderServiceId: order.id,
        invoiceNumber: `NF-${order.id}-${Date.now()}`,
        subtotal,
        expensesTotal: totalExpenses,
        taxRate,
        taxAmount,
        discount,
        total,
        status: 'rascunho',
        paymentMethod,
        dueDate: dueDate ? new Date(dueDate) : null,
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
      message: 'Fatura gerada com sucesso', 
      invoice 
    });
  } catch (err) {
    console.error('❌ Erro:', err);
    res.status(500).json({ error: 'Erro ao gerar fatura' });
  }
};

exports.getAllInvoices = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const invoice = await prisma.invoice.findMany({
      where: { tenantId }
    })

     res.json(invoice);
  } catch (err) {
    console.error(err)
  }
}

/**
 * GET /invoices/order/:orderId
 * Obter fatura de uma OS
 */
exports.getInvoiceByOrder = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { orderId } = req.params;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se ordem pertence ao tenant
    const order = await prisma.orderService.findFirst({
      where: {
        id: Number(orderId),
        tenantId
      }
    });

    if (!order) {
      return res.status(404).json({ error: 'OS não encontrada' });
    }

    const invoice = await prisma.invoice.findFirst({
      where: { orderServiceId: order.id },
      include: {
        orderService: {
          select: {
            id: true,
            number: true,
            tenantId: true,
            client: { select: { name: true } }
          }
        },
        payments: { orderBy: { paidAt: 'desc' } }
      }
    });

    if (!invoice) {
      return res.status(404).json({ error: 'Fatura não encontrada' });
    }

    res.json(invoice);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao buscar fatura' });
  }
};

/**
 * GET /invoices/:invoiceId/pdf
 * Gerar PDF da fatura
 */
exports.generatePdfInvoice = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { invoiceId } = req.params;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const invoice = await prisma.invoice.findFirst({
      where: { id: Number(invoiceId) },
      include: {
        orderService: {
          where: { tenantId }, // ✅ Garantir isolamento por tenant
          include: {
            client: true,
            serviceItems: {
              include: { service: true }
            },
            expenses: true
          }
        }
      }
    });

    if (!invoice || !invoice.orderService || invoice.orderService.length === 0) {
      return res.status(404).json({ error: 'Fatura não encontrada' });
    }

    const os = invoice.orderService[0];

    const filename = `nf_${invoice.id}.pdf`;
    const filepath = path.join(__dirname, '../../public/nf/', filename);

    // Criar diretório se não existir
    const dir = path.dirname(filepath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const doc = new pdfkit({ margin: 40 });
    const stream = fs.createWriteStream(filepath);
    doc.pipe(stream);

    const subtotal = invoice.subtotal ?? 0;
    const expensesTotal = invoice.expensesTotal ?? 0;
    const taxRate = invoice.taxRate ?? 0;
    const taxAmount = invoice.taxAmount ?? 0;
    const discount = invoice.discount ?? 0;
    const total = invoice.total ?? 0;
    const bruto = subtotal + expensesTotal;

    // CABEÇALHO
    doc
      .fontSize(18)
      .text('NOTA FISCAL DE SERVIÇOS', { align: 'center' })
      .moveDown(0.5);

    doc
      .fontSize(10)
      .text(`Número: ${invoice.invoiceNumber || '-'}`, { align: 'right' })
      .text(`Data: ${new Date().toLocaleDateString('pt-BR')}`, { align: 'right' })
      .moveDown(1);

    // DADOS DA OS / CLIENTE
    const client = os.client;

    doc
      .fontSize(12)
      .text(`OS Interna: ${os.number}`, { continued: true })
      .text(`   |   OS Física: ${os.physicalNumber || '-'}`)
      .moveDown(0.3);

    doc.text(`Cliente: ${client.name}`);
    if (client.documento) doc.text(`Documento: ${client.documento}`);
    if (client.email) doc.text(`E-mail: ${client.email}`);
    if (client.phone) doc.text(`Telefone: ${client.phone}`);
    doc.moveDown(1);

    // LINHA SEPARADORA
    doc
      .moveTo(40, doc.y)
      .lineTo(570, doc.y)
      .strokeColor('#cccccc')
      .stroke()
      .moveDown(0.5);

    // SERVIÇOS
    doc.fontSize(13).text('Serviços Prestados', { underline: true }).moveDown(0.5);

    if (os.serviceItems.length === 0) {
      doc.fontSize(10).text('Nenhum serviço registrado.', { italics: true });
    } else {
      os.serviceItems.forEach(si => {
        const unit = si.unitPrice ?? 0;
        const lineTotal = si.totalPrice ?? unit * (si.quantity || 0);

        doc
          .fontSize(11)
          .text(`${si.service?.name || 'Serviço sem nome'}`, { continued: true })
          .fontSize(10)
          .text(`  |  Qtd: ${si.quantity}  |  Vlr Unit.: R$ ${unit.toFixed(2)}  |  Total: R$ ${lineTotal.toFixed(2)}`);

        if (si.notes) {
          doc
            .fontSize(9)
            .fillColor('#555555')
            .text(`Obs: ${si.notes}`)
            .fillColor('black');
        }
      });
    }

    doc
      .moveDown(0.5)
      .fontSize(11)
      .text(`Subtotal Serviços: R$ ${subtotal.toFixed(2)}`, { align: 'right' })
      .moveDown(1);

    // DESPESAS
    doc.fontSize(13).text('Despesas Reembolsáveis', { underline: true }).moveDown(0.5);

    const approvedExpenses = os.expenses.filter(e => e.approved);

    if (approvedExpenses.length === 0) {
      doc.fontSize(10).text('Nenhuma despesa aprovada.', { italics: true });
    } else {
      approvedExpenses.forEach(e => {
        doc
          .fontSize(11)
          .text(`${e.description}`, { continued: true })
          .fontSize(10)
          .text(`  |  Valor: R$ ${e.amount.toFixed(2)}`);
      });
    }

    doc
      .moveDown(0.5)
      .fontSize(11)
      .text(`Total Despesas: R$ ${expensesTotal.toFixed(2)}`, { align: 'right' })
      .moveDown(1);

    // RESUMO FINANCEIRO
    doc
      .moveTo(40, doc.y)
      .lineTo(570, doc.y)
      .strokeColor('#cccccc')
      .stroke()
      .moveDown(0.5);

    doc.fontSize(13).text('Resumo Financeiro', { underline: true }).moveDown(0.5);

    doc.fontSize(11).text(`Subtotal Serviços: R$ ${subtotal.toFixed(2)}`);
    doc.text(`Total Despesas:   R$ ${expensesTotal.toFixed(2)}`);
    doc.text(`Subtotal Bruto:   R$ ${bruto.toFixed(2)}`);
    doc.text(`Imposto (${taxRate}%): R$ ${taxAmount.toFixed(2)}`);
    if (discount > 0) doc.text(`Desconto:         R$ ${discount.toFixed(2)}`);

    doc
      .moveDown(0.5)
      .fontSize(13)
      .text(`TOTAL A PAGAR: R$ ${total.toFixed(2)}`, { align: 'right' })
      .moveDown(1);

    // RODAPÉ
    doc
      .fontSize(9)
      .fillColor('#666666')
      .text(
        'Esta nota fiscal refere-se exclusivamente a serviços prestados. ' +
        'Em caso de dúvidas, entre em contato com nosso setor financeiro.',
        { align: 'center' }
      );

    doc.end();

    stream.on('finish', () => {
      res.download(filepath, filename, () => {
        try {
          fs.unlinkSync(filepath);
        } catch (_) { }
      });
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao gerar PDF' });
  }
};

/**
 * POST /invoices/:invoiceId/payment
 * Registrar pagamento
 */
exports.registerPayment = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { invoiceId } = req.params;
    const { paidAmount, paymentDate, paymentMethod, notes } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se invoice pertence ao tenant
    const invoice = await prisma.invoice.findFirst({
      where: {
        id: Number(invoiceId),
        orderService: { tenantId }
      }
    });

    if (!invoice) {
      return res.status(404).json({ error: 'Fatura não encontrada' });
    }

    if (!paidAmount || paidAmount <= 0) {
      return res.status(400).json({ error: 'Valor de pagamento inválido' });
    }

    // Validar se pode pagar
    const remaining = invoice.total - invoice.amountPaid;
    if (paidAmount > remaining) {
      return res.status(400).json({
        error: `Valor não pode ser maior que o saldo de R$ ${remaining.toFixed(2)}`
      });
    }

    // Criar registro de pagamento
    const payment = await prisma.payment.create({
      data: {
        invoiceId: Number(invoiceId),
        amount: Number(paidAmount),
        method: paymentMethod || 'PIX',
        paidAt: paymentDate ? new Date(paymentDate) : new Date()
      }
    });

    // Atualizar fatura
    const newAmountPaid = invoice.amountPaid + paidAmount;
    let newStatus = invoice.status;

    if (newAmountPaid >= invoice.total) {
      newStatus = 'paga';
    } else if (newAmountPaid > 0) {
      newStatus = 'pago_parcial';
    }

    const updatedInvoice = await prisma.invoice.update({
      where: { id: Number(invoiceId) },
      data: {
        amountPaid: newAmountPaid,
        status: newStatus,
        paidAt: newAmountPaid >= invoice.total ? new Date() : invoice.paidAt
      },
      include: {
        orderService: {
          select: { id: true, number: true, tenantId: true }
        },
        payments: { orderBy: { paidAt: 'desc' } }
      }
    });

    res.json({ 
      message: 'Pagamento registrado com sucesso', 
      invoice: updatedInvoice,
      payment
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao registrar pagamento' });
  }
};

/**
 * GET /invoices/summary
 * Resumo de faturamento por período
 */
exports.getSummary = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { startDate, endDate } = req.query;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const whereClause = {
      orderService: { tenantId } // ✅ Filtrar por tenant
    };

    if (startDate || endDate) {
      whereClause.createdAt = {};
      if (startDate) whereClause.createdAt.gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        whereClause.createdAt.lte = end;
      }
    }

    const invoices = await prisma.invoice.findMany({
      where: whereClause,
      include: { payments: true }
    });

    const summary = {
      totalFaturado: 0,
      totalPago: 0,
      totalPendente: 0,
      totalDespesas: 0,
      totalInvoices: invoices.length,
      invoicesPagas: 0,
      invoicesPendentes: 0
    };

    invoices.forEach(inv => {
      summary.totalFaturado += inv.total;
      summary.totalPago += inv.amountPaid;
      summary.totalPendente += (inv.total - inv.amountPaid);
      summary.totalDespesas += inv.expensesTotal;

      if (inv.status === 'paga') {
        summary.invoicesPagas++;
      } else {
        summary.invoicesPendentes++;
      }
    });

    res.json({
      period: { startDate: startDate || null, endDate: endDate || null },
      summary,
      invoices: invoices.map(inv => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        total: inv.total,
        amountPaid: inv.amountPaid,
        status: inv.status,
        createdAt: inv.createdAt
      }))
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro no resumo financeiro' });
  }
};
