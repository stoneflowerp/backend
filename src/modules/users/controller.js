const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const bcrypt = require('bcrypt');
const PDFDocument = require('pdfkit');

exports.getAllUsers = async (req, res) => {
  const users = await prisma.user.findMany({
    select: { id: true, name: true, email: true, role: true, status: true, createdAt: true },
    orderBy: {
      name: 'asc',
    },
  });
  res.json(users);
};

exports.getUserById = async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: Number(req.params.id) },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      createdAt: true,
      commissionPercent: true,
      commissionFixed: true,
    },
  });
  if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });
  res.json(user);
};

exports.createUser = async (req, res) => {
  const { name, email, password, role, commissionPercent, commissionFixed } = req.body;
  const hash = await bcrypt.hash(password, 10);

  try {
    const user = await prisma.user.create({
      data: {
        name,
        email,
        password: hash,
        role,
        commissionPercent:
          commissionPercent !== undefined && commissionPercent !== null
            ? Number(commissionPercent) / 100   // 10 -> 0.1
            : null,
        commissionFixed:
          commissionFixed !== undefined && commissionFixed !== null
            ? Number(commissionFixed)          // aqui NÃO divide por 100, é valor em R$
            : null,
      },
    });
    res
      .status(201)
      .json({ id: user.id, name: user.name, email: user.email, role: user.role });
  } catch (err) {
    console.log(err);
    res.status(400).json({ error: 'Usuário já existe ou dados inválidos.' });
  }
};

exports.updateUser = async (req, res) => {
  const { name, email, password, role, status, commissionPercent, commissionFixed } = req.body;

  try {
    const data = {
      name,
      email,
      role,
      status,
      commissionPercent:
        commissionPercent !== undefined && commissionPercent !== null
          ? Number(commissionPercent) / 100   // 10 -> 0.1
          : null,
      commissionFixed:
        commissionFixed !== undefined && commissionFixed !== null
          ? Number(commissionFixed)          // aqui NÃO divide por 100, é valor em R$
          : null,
    };

    // só atualiza senha se veio alguma coisa
    if (password) {
      const hash = await bcrypt.hash(password, 10);
      data.password = hash;
    }

    const user = await prisma.user.update({
      where: { id: Number(req.params.id) },
      data,
    });

    res.json(user);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: 'Erro ao atualizar usuário.' });
  }
};

exports.deleteUser = async (req, res) => {
  try {
    await prisma.user.delete({ where: { id: Number(req.params.id) } });
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: 'Erro ao remover usuário.' });
  }
};

exports.getTechnicians = async (req, res) => {
  const technicians = await prisma.user.findMany({
    where: { role: 'TECHNICIAN' },
    select: { id: true, name: true, email: true }
  });
  res.json(technicians);
};

exports.updateTechnicianCommission = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { commissionPercent, commissionFixed } = req.body;

    const user = await prisma.user.update({
      where: { id },
      data: {
        commissionPercent:
          commissionPercent !== undefined && commissionPercent !== null
            ? Number(commissionPercent) / 100   // 10 -> 0.1
            : null,
        commissionFixed:
          commissionFixed !== undefined && commissionFixed !== null
            ? Number(commissionFixed)          // aqui NÃO divide por 100, é valor em R$
            : null,
      },

    });

    return res.json(user);
  } catch (e) {
    console.error(e);
    return res.status(400).json({ error: e.message });
  }
};


// GET /commission/technicians/:id/summary?from=2025-01-01&to=2025-12-31
exports.getTechnicianCommissionSummary = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { from, to } = req.query;

    const dateFilter = {};
    if (from || to) {
      dateFilter.createdAt = {};
      if (from) dateFilter.createdAt.gte = new Date(from);
      if (to) dateFilter.createdAt.lte = new Date(to);
    }

    // OS do técnico no período
    const orders = await prisma.orderService.findMany({
      where: {
        assignedTo: id,
        billingValue: { not: null },
        ...dateFilter,
      },
      select: {
        id: true,
        number: true,
        status: true,
        billingValue: true,
        createdAt: true,
      },
    });

    const technician = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        commissionPercent: true,
        commissionFixed: true,
      },
    });

    if (!technician) {
      return res.status(404).json({ error: 'Técnico não encontrado' });
    }

    // calcula comissão teórica por OS
    const ordersWithCommission = orders.map(os => {
      let commission = 0;

      if (technician.commissionPercent) {
        commission += (os.billingValue || 0) * technician.commissionPercent;
      }
      if (technician.commissionFixed) {
        commission += technician.commissionFixed;
      }

      return {
        ...os,
        commission,
      };
    });

    const totalCommission = ordersWithCommission.reduce((sum, os) => sum + os.commission, 0);

    // pagamentos já feitos
    const payments = await prisma.commissionPayment.findMany({
      where: {
        technicianId: id,
        ...(from || to
          ? {
            paidAt: {
              gte: from ? new Date(from) : undefined,
              lte: to ? new Date(to) : undefined,
            },
          }
          : {}),
      },
    });

    const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);

    const balance = totalCommission - totalPaid;

    return res.json({
      technician,
      period: { from: from || null, to: to || null },
      totals: {
        totalCommission,
        totalPaid,
        balance,
      },
      orders: ordersWithCommission,
      payments,
    });
  } catch (e) {
    console.error(e);
    return res.status(400).json({ error: e.message });
  }
};

// POST /commission/technicians/:id/payments
exports.createCommissionPayment = async (req, res) => {
  try {
    const technicianId = Number(req.params.id);
    const { amount, orderServiceId, notes } = req.body;

    if (!amount) {
      return res.status(400).json({ error: 'Valor do pagamento é obrigatório.' });
    }

    const payment = await prisma.commissionPayment.create({
      data: {
        technicianId,
        amount: Number(amount),
        orderServiceId: orderServiceId ? Number(orderServiceId) : null,
        notes: notes || null,
      },
    });

    return res.status(201).json(payment);
  } catch (e) {
    console.error(e);
    return res.status(400).json({ error: e.message });
  }
};

// GET /commission/technicians/:id/payments
exports.listCommissionPayments = async (req, res) => {
  try {
    const technicianId = Number(req.params.id);

    const payments = await prisma.commissionPayment.findMany({
      where: { technicianId },
      orderBy: { paidAt: 'desc' },
      include: {
        orderService: {
          select: { id: true, number: true },
        },
      },
    });

    return res.json(payments);
  } catch (e) {
    console.error(e);
    return res.status(400).json({ error: e.message });
  }
};

// controllers/commissionController.js
exports.getTechnicianCommissionReport = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { from, to } = req.query;

    const dateFilter = {};
    if (from || to) {
      dateFilter.createdAt = {};
      if (from) dateFilter.createdAt.gte = new Date(from);
      if (to) dateFilter.createdAt.lte = new Date(to);
    }

    const technician = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        commissionPercent: true,
        commissionFixed: true,
      },
    });
    if (!technician) {
      return res.status(404).json({ error: 'Técnico não encontrado.' });
    }

    const orders = await prisma.orderService.findMany({
      where: {
        assignedTo: id,
        billingValue: { not: null },
        ...dateFilter,
      },
      select: {
        id: true,
        number: true,
        status: true,
        billingValue: true,
        createdAt: true,
      },
    });

    const ordersWithCommission = orders.map((os) => {
      let commission = 0;
      if (technician.commissionPercent) {
        commission += (os.billingValue || 0) * technician.commissionPercent;
      }
      if (technician.commissionFixed) {
        commission += technician.commissionFixed;
      }
      return { ...os, commission };
    });

    const payments = await prisma.commissionPayment.findMany({
      where: {
        technicianId: id,
        ...(from || to
          ? {
            paidAt: {
              gte: from ? new Date(from) : undefined,
              lte: to ? new Date(to) : undefined,
            },
          }
          : {}),
      },
      orderBy: { paidAt: 'asc' },
    });

    const totalCommission = ordersWithCommission.reduce(
      (sum, os) => sum + os.commission,
      0
    );
    const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
    const balance = totalCommission - totalPaid;

    // aqui devolvemos tudo pronto para o front montar PDF/Excel/CSV
    return res.json({
      technician,
      period: { from: from || null, to: to || null },
      totals: { totalCommission, totalPaid, balance },
      orders: ordersWithCommission,
      payments,
    });
  } catch (e) {
    console.error(e);
    return res.status(400).json({ error: e.message });
  }
};

exports.getTechnicianCommissionReportPDF = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { from, to } = req.query;

    const dateFilter = {};
    if (from || to) {
      dateFilter.createdAt = {};
      if (from) dateFilter.createdAt.gte = new Date(from);
      if (to) dateFilter.createdAt.lte = new Date(to);
    }

    const technician = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        commissionPercent: true,
        commissionFixed: true,
      },
    });

    if (!technician) {
      return res.status(404).json({ error: 'Técnico não encontrado.' });
    }

    const orders = await prisma.orderService.findMany({
      where: {
        assignedTo: id,
        billingValue: { not: null },
        ...dateFilter,
      },
      select: {
        id: true,
        number: true,
        status: true,
        billingValue: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const ordersWithCommission = orders.map((os) => {
      let commission = 0;
      if (technician.commissionPercent) {
        commission += (os.billingValue || 0) * technician.commissionPercent;
      }
      if (technician.commissionFixed) {
        commission += technician.commissionFixed;
      }
      return { ...os, commission };
    });

    const payments = await prisma.commissionPayment.findMany({
      where: {
        technicianId: id,
        ...(from || to
          ? {
            paidAt: {
              gte: from ? new Date(from) : undefined,
              lte: to ? new Date(to) : undefined,
            },
          }
          : {}),
      },
      orderBy: { paidAt: 'desc' },
    });

    const totalCommission = ordersWithCommission.reduce(
      (sum, os) => sum + os.commission,
      0
    );
    const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
    const balance = totalCommission - totalPaid;

    const doc = new PDFDocument({
      margin: 40,
      size: 'A4',
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="relatorio-comissao-${technician.id}.pdf"`
    );

    doc.pipe(res);

    // ======================================================
    // CABEÇALHO
    // ======================================================
    doc
      .fillColor('#1f2937')
      .rect(0, 0, doc.page.width, 100)
      .fill();

    doc
      .fillColor('#fff')
      .fontSize(28)
      .font('Helvetica-Bold')
      .text('RELATÓRIO DE COMISSÃO', 40, 25);

    doc
      .fontSize(11)
      .fillColor('#d1d5db')
      .font('Helvetica')
      .text('Assist Solutions - Sistema de Gestão', 40, 60);

    // ======================================================
    // DADOS DO TÉCNICO
    // ======================================================
    let yPos = 130;

    doc
      .fillColor('#1f2937')
      .fontSize(13)
      .font('Helvetica-Bold')
      .text('TÉCNICO', 40, yPos);

    yPos += 20;

    doc
      .fontSize(11)
      .fillColor('#374151')
      .font('Helvetica')
      .text(`Nome: ${technician.name}`, 40, yPos);

    yPos += 16;
    doc.text(`Email: ${technician.email}`, 40, yPos);

    yPos += 16;
    doc.text(
      `Comissão: ${(technician.commissionPercent || 0) * 100}% | Fixo por OS: R$ ${(technician.commissionFixed || 0).toFixed(2)}`,
      40,
      yPos
    );

    yPos += 30;

    // ======================================================
    // PERÍODO
    // ======================================================
    doc
      .fillColor('#1f2937')
      .fontSize(13)
      .font('Helvetica-Bold')
      .text('PERÍODO', 40, yPos);

    yPos += 18;

    doc
      .fontSize(11)
      .fillColor('#374151')
      .font('Helvetica')
      .text(
        `De: ${from ? new Date(from).toLocaleDateString('pt-BR') : 'Sem restrição'
        }`,
        40,
        yPos
      );

    yPos += 16;
    doc.text(
      `Até: ${to ? new Date(to).toLocaleDateString('pt-BR') : 'Sem restrição'
      }`,
      40,
      yPos
    );

    yPos += 35;

    // ======================================================
    // CARDS DE TOTAIS
    // ======================================================
    const cardWidth = 140;
    const cardHeight = 70;
    const cardSpacing = 20;
    const startX = 40;

    // Card 1 - Total comissão
    doc
      .fillColor('#dcfce7')
      .rect(startX, yPos, cardWidth, cardHeight)
      .fill()
      .fillColor('#166534')
      .fontSize(9)
      .font('Helvetica-Bold')
      .text('TOTAL COMISSÃO', startX + 10, yPos + 8);

    doc
      .fontSize(16)
      .text(`R$ ${totalCommission.toFixed(2)}`, startX + 10, yPos + 28, {
        width: cardWidth - 20,
      });

    // Card 2 - Total pago
    doc
      .fillColor('#dbeafe')
      .rect(startX + cardWidth + cardSpacing, yPos, cardWidth, cardHeight)
      .fill()
      .fillColor('#0c4a6e')
      .fontSize(9)
      .font('Helvetica-Bold')
      .text(
        'TOTAL PAGO',
        startX + cardWidth + cardSpacing + 10,
        yPos + 8
      );

    doc
      .fontSize(16)
      .text(
        `R$ ${totalPaid.toFixed(2)}`,
        startX + cardWidth + cardSpacing + 10,
        yPos + 28,
        { width: cardWidth - 20 }
      );

    // Card 3 - Saldo
    const saldoColor = balance > 0 ? '#fed7aa' : '#fecaca';
    const saldoTextColor = balance > 0 ? '#92400e' : '#991b1b';

    doc
      .fillColor(saldoColor)
      .rect(startX + (cardWidth + cardSpacing) * 2, yPos, cardWidth, cardHeight)
      .fill()
      .fillColor(saldoTextColor)
      .fontSize(9)
      .font('Helvetica-Bold')
      .text(
        'SALDO A PAGAR',
        startX + (cardWidth + cardSpacing) * 2 + 10,
        yPos + 8
      );

    doc
      .fontSize(16)
      .text(
        `R$ ${balance.toFixed(2)}`,
        startX + (cardWidth + cardSpacing) * 2 + 10,
        yPos + 28,
        { width: cardWidth - 20 }
      );

    yPos += cardHeight + 40;

    // ======================================================
    // TABELA DE ORDENS DE SERVIÇO
    // ======================================================
    doc
      .fillColor('#1f2937')
      .fontSize(13)
      .font('Helvetica-Bold')
      .text(
        `ORDENS DE SERVIÇO (${ordersWithCommission.length})`,
        40,
        yPos
      );

    yPos += 25;

    const tableLeft = 40;
    const tableWidth = 520;

    const cols = {
      numero: { x: tableLeft, width: 60 },
      status: { x: tableLeft + 60, width: 80 },
      data: { x: tableLeft + 140, width: 80 },
      valor: { x: tableLeft + 220, width: 100 },
      comissao: { x: tableLeft + 320, width: 120 },
    };

    // Cabeçalho
    doc
      .fillColor('#f3f4f6')
      .rect(tableLeft, yPos - 5, tableWidth, 25)
      .fill();

    doc
      .fillColor('#374151')
      .fontSize(10)
      .font('Helvetica-Bold');

    doc.text('Número', cols.numero.x, yPos + 5, { width: cols.numero.width });
    doc.text('Status', cols.status.x, yPos + 5, { width: cols.status.width });
    doc.text('Data', cols.data.x, yPos + 5, { width: cols.data.width });
    doc.text('Valor (R$)', cols.valor.x, yPos + 5, {
      width: cols.valor.width,
      align: 'right',
    });
    doc.text('Comissão (R$)', cols.comissao.x, yPos + 5, {
      width: cols.comissao.width,
      align: 'right',
    });

    yPos += 30;

    doc
      .fontSize(10)
      .font('Helvetica')
      .fillColor('#374151');

    let rowIndex = 0;
    ordersWithCommission.forEach((os) => {
      if (yPos > 700) {
        doc.addPage();
        yPos = 40;
      }

      if (rowIndex % 2 === 0) {
        doc.fillColor('#f9fafb').rect(tableLeft, yPos - 5, tableWidth, 20).fill();
      }

      doc.fillColor('#374151');

      doc.text(os.number, cols.numero.x, yPos, {
        width: cols.numero.width,
      });
      doc.text(os.status, cols.status.x, yPos, {
        width: cols.status.width,
      });
      doc.text(
        new Date(os.createdAt).toLocaleDateString('pt-BR'),
        cols.data.x,
        yPos,
        { width: cols.data.width }
      );
      doc.text(os.billingValue?.toFixed(2), cols.valor.x, yPos, {
        width: cols.valor.width,
        align: 'right',
      });
      doc.text(os.commission.toFixed(2), cols.comissao.x, yPos, {
        width: cols.comissao.width,
        align: 'right',
      });

      yPos += 20;
      rowIndex += 1;
    });

    yPos += 30;

    // ======================================================
    // TABELA DE PAGAMENTOS
    // ======================================================
    doc
      .fillColor('#1f2937')
      .fontSize(13)
      .font('Helvetica-Bold')
      .text(`PAGAMENTOS REGISTRADOS (${payments.length})`, 40, yPos);

    yPos += 25;

    const payCols = {
      data: { x: tableLeft, width: 80 },
      valor: { x: tableLeft + 90, width: 80 },
      os: { x: tableLeft + 180, width: 60 },
      obs: { x: tableLeft + 250, width: 260 },
    };

    doc
      .fillColor('#f3f4f6')
      .rect(tableLeft, yPos - 5, tableWidth, 25)
      .fill();

    doc
      .fillColor('#374151')
      .fontSize(10)
      .font('Helvetica-Bold');

    doc.text('Data', payCols.data.x, yPos + 5, { width: payCols.data.width });
    doc.text('Valor (R$)', payCols.valor.x, yPos + 5, {
      width: payCols.valor.width,
      align: 'right',
    });
    doc.text('OS', payCols.os.x, yPos + 5, { width: payCols.os.width });
    doc.text('Observação', payCols.obs.x, yPos + 5, {
      width: payCols.obs.width,
    });

    yPos += 30;

    doc
      .fontSize(10)
      .font('Helvetica')
      .fillColor('#374151');

    if (payments.length === 0) {
      doc
        .fillColor('#9ca3af')
        .text(
          'Nenhum pagamento registrado para este período.',
          tableLeft,
          yPos
        );
      yPos += 20;
    } else {
      rowIndex = 0;
      payments.forEach((p) => {
        if (yPos > 700) {
          doc.addPage();
          yPos = 40;
        }

        if (rowIndex % 2 === 0) {
          doc
            .fillColor('#f9fafb')
            .rect(tableLeft, yPos - 5, tableWidth, 20)
            .fill();
        }

        doc.fillColor('#374151');

        doc.text(
          new Date(p.paidAt).toLocaleDateString('pt-BR'),
          payCols.data.x,
          yPos,
          { width: payCols.data.width }
        );
        doc.text(p.amount.toFixed(2), payCols.valor.x, yPos, {
          width: payCols.valor.width,
          align: 'right',
        });
        doc.text(p.orderServiceId?.toString() || '-', payCols.os.x, yPos, {
          width: payCols.os.width,
        });
        doc.text(p.notes || '-', payCols.obs.x, yPos, {
          width: payCols.obs.width,
        });

        yPos += 20;
        rowIndex += 1;
      });
    }

    doc
      .fontSize(8)
      .fillColor('#9ca3af')
      .text(
        `Gerado em ${new Date().toLocaleString('pt-BR')} | Assist Solutions`,
        40,
        doc.page.height - 40,
        { align: 'center' }
      );

    doc.end();
  } catch (e) {
    console.error(e);
    res.status(400).json({
      error: e.message || 'Erro ao gerar relatório PDF.',
    });
  }
};
