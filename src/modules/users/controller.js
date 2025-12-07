// controllers/userController.js

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const bcrypt = require('bcrypt');
const PDFDocument = require('pdfkit');

/**
 * GET /users
 * Listar todos os usuários do tenant
 */
exports.getAllUsers = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { role, status } = req.query;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const where = {
      tenantId, // ✅ Filtrar por tenant
      ...(role && { role }),
      ...(status && { status })
    };

    const users = await prisma.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        createdAt: true
      },
      orderBy: { name: 'asc' }
    });

    res.json(users);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao listar usuários' });
  }
};

/**
 * GET /users/:id
 * Buscar usuário por ID
 */
exports.getUserById = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const userId = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const user = await prisma.user.findFirst({
      where: { id: userId, tenantId }, // ✅ Garantir isolamento
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
        commissionPercent: true,
        commissionFixed: true
      }
    });

    if (!user) {
      return res.status(404).json({ error: 'Usuário não encontrado' });
    }

    res.json(user);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao buscar usuário' });
  }
};

/**
 * POST /users
 * Criar novo usuário
 */
exports.createUser = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { name, email, password, role, commissionPercent, commissionFixed } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!['ADMIN', 'TENANT_ADMIN'].includes(req.user?.role)) {
      return res.status(403).json({ error: 'Acesso negado' });
    }

    // Validações
    if (!name || !email || !password || !role) {
      return res.status(400).json({ 
        error: 'Nome, email, senha e role são obrigatórios' 
      });
    }

    if (password.length < 6) {
      return res.status(400).json({ 
        error: 'Senha deve ter pelo menos 6 caracteres' 
      });
    }

    // ✅ Verificar se email já existe no tenant
    const existingUser = await prisma.user.findFirst({
      where: {
        tenantId,
        email: { equals: email.toLowerCase(), mode: 'insensitive' }
      }
    });

    if (existingUser) {
      return res.status(409).json({ error: 'Email já existe neste tenant' });
    }

    const hash = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        tenantId, // ✅ Adicionar tenantId
        name,
        email: email.toLowerCase(),
        password: hash,
        role,
        status: 'ATIVO',
        commissionPercent:
          commissionPercent !== undefined && commissionPercent !== null
            ? Number(commissionPercent) / 100
            : null,
        commissionFixed:
          commissionFixed !== undefined && commissionFixed !== null
            ? Number(commissionFixed)
            : null,
        createdAt: new Date()
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true
      }
    });

    res.status(201).json(user);
  } catch (err) {
    console.error(err);
    res.status(400).json({ 
      error: 'Erro ao criar usuário',
      details: err.message 
    });
  }
};

/**
 * PUT /users/:id
 * Atualizar usuário
 */
exports.updateUser = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const userId = Number(req.params.id);
    const { name, email, password, role, status, commissionPercent, commissionFixed } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!['ADMIN', 'TENANT_ADMIN'].includes(req.user?.role)) {
      return res.status(403).json({ error: 'Acesso negado' });
    }

    // ✅ Verificar se usuário pertence ao tenant
    const existingUser = await prisma.user.findFirst({
      where: { id: userId, tenantId }
    });

    if (!existingUser) {
      return res.status(404).json({ error: 'Usuário não encontrado' });
    }

    // ✅ Se está alterando email, validar unicidade no tenant
    if (email && email.toLowerCase() !== existingUser.email) {
      const duplicate = await prisma.user.findFirst({
        where: {
          tenantId,
          email: { equals: email.toLowerCase(), mode: 'insensitive' },
          NOT: { id: userId }
        }
      });

      if (duplicate) {
        return res.status(409).json({ error: 'Email já existe neste tenant' });
      }
    }

    const data = {
      ...(name && { name }),
      ...(email && { email: email.toLowerCase() }),
      ...(role && { role }),
      ...(status && { status }),
      commissionPercent:
        commissionPercent !== undefined && commissionPercent !== null
          ? Number(commissionPercent) / 100
          : existingUser.commissionPercent,
      commissionFixed:
        commissionFixed !== undefined && commissionFixed !== null
          ? Number(commissionFixed)
          : existingUser.commissionFixed,
      updatedAt: new Date()
    };

    if (password) {
      if (password.length < 6) {
        return res.status(400).json({ 
          error: 'Senha deve ter pelo menos 6 caracteres' 
        });
      }
      data.password = await bcrypt.hash(password, 10);
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        commissionPercent: true,
        commissionFixed: true
      }
    });

    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao atualizar usuário',
      details: err.message 
    });
  }
};

/**
 * DELETE /users/:id
 * Deletar usuário
 */
exports.deleteUser = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const userId = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (req.user?.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Acesso negado' });
    }

    const user = await prisma.user.findFirst({
      where: { id: userId, tenantId }
    });

    if (!user) {
      return res.status(404).json({ error: 'Usuário não encontrado' });
    }

    // Não permitir deletar se é o único admin
    if (user.role === 'ADMIN') {
      const adminCount = await prisma.user.count({
        where: { tenantId, role: 'ADMIN' }
      });

      if (adminCount === 1) {
        return res.status(400).json({ 
          error: 'Não é possível deletar o único administrador' 
        });
      }
    }

    await prisma.user.delete({ where: { id: userId } });

    res.json({ success: true, message: 'Usuário deletado com sucesso' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao deletar usuário',
      details: err.message 
    });
  }
};

/**
 * GET /users/technicians
 * Listar todos os técnicos do tenant
 */
exports.getTechnicians = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const technicians = await prisma.user.findMany({
      where: {
        tenantId, // ✅ Filtrar por tenant
        role: 'TECHNICIAN',
        status: 'ATIVO'
      },
      select: {
        id: true,
        name: true,
        email: true,
        commissionPercent: true,
        commissionFixed: true
      },
      orderBy: { name: 'asc' }
    });

    res.json(technicians);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao listar técnicos' });
  }
};

/**
 * PUT /users/:id/commission
 * Atualizar comissão do técnico
 */
exports.updateTechnicianCommission = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const technicianId = Number(req.params.id);
    const { commissionPercent, commissionFixed } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!['ADMIN', 'TENANT_ADMIN'].includes(req.user?.role)) {
      return res.status(403).json({ error: 'Acesso negado' });
    }

    // ✅ Verificar se técnico pertence ao tenant
    const technician = await prisma.user.findFirst({
      where: { id: technicianId, tenantId, role: 'TECHNICIAN' }
    });

    if (!technician) {
      return res.status(404).json({ error: 'Técnico não encontrado' });
    }

    const updated = await prisma.user.update({
      where: { id: technicianId },
      data: {
        commissionPercent:
          commissionPercent !== undefined && commissionPercent !== null
            ? Number(commissionPercent) / 100
            : technician.commissionPercent,
        commissionFixed:
          commissionFixed !== undefined && commissionFixed !== null
            ? Number(commissionFixed)
            : technician.commissionFixed,
        updatedAt: new Date()
      },
      select: {
        id: true,
        name: true,
        commissionPercent: true,
        commissionFixed: true
      }
    });

    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao atualizar comissão',
      details: err.message 
    });
  }
};

/**
 * GET /commission/technicians/:id/summary
 * Resumo de comissão do técnico
 */
exports.getTechnicianCommissionSummary = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const technicianId = Number(req.params.id);
    const { from, to } = req.query;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se técnico pertence ao tenant
    const technician = await prisma.user.findFirst({
      where: { id: technicianId, tenantId },
      select: {
        id: true,
        name: true,
        commissionPercent: true,
        commissionFixed: true
      }
    });

    if (!technician) {
      return res.status(404).json({ error: 'Técnico não encontrado' });
    }

    const dateFilter = {};
    if (from || to) {
      dateFilter.createdAt = {};
      if (from) dateFilter.createdAt.gte = new Date(from);
      if (to) {
        const endDate = new Date(to);
        endDate.setHours(23, 59, 59, 999);
        dateFilter.createdAt.lte = endDate;
      }
    }

    // ✅ Buscar OS do técnico no tenant
    const orders = await prisma.orderService.findMany({
      where: {
        tenantId, // ✅ Filtrar por tenant
        assignedTo: technicianId,
        billingValue: { not: null },
        ...dateFilter
      },
      select: {
        id: true,
        number: true,
        status: true,
        billingValue: true,
        createdAt: true
      }
    });

    // Calcular comissão por OS
    const ordersWithCommission = orders.map(os => {
      let commission = 0;

      if (technician.commissionPercent) {
        commission += (os.billingValue || 0) * technician.commissionPercent;
      }
      if (technician.commissionFixed) {
        commission += technician.commissionFixed;
      }

      return { ...os, commission };
    });

    const totalCommission = ordersWithCommission.reduce(
      (sum, os) => sum + os.commission,
      0
    );

    // ✅ Buscar pagamentos do técnico no tenant
    const payments = await prisma.commissionPayment.findMany({
      where: {
        technicianId,
        orderService: { tenantId }, // ✅ Filtrar por tenant
        ...(from || to
          ? {
              paidAt: {
                gte: from ? new Date(from) : undefined,
                lte: to ? new Date(to) : undefined
              }
            }
          : {})
      }
    });

    const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
    const balance = totalCommission - totalPaid;

    res.json({
      technician,
      period: { from: from || null, to: to || null },
      totals: {
        totalCommission: parseFloat(totalCommission.toFixed(2)),
        totalPaid: parseFloat(totalPaid.toFixed(2)),
        balance: parseFloat(balance.toFixed(2))
      },
      orders: ordersWithCommission.map(o => ({
        ...o,
        commission: parseFloat(o.commission.toFixed(2))
      })),
      payments: payments.length
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao buscar resumo de comissão',
      details: err.message 
    });
  }
};

/**
 * POST /commission/technicians/:id/payments
 * Registrar pagamento de comissão
 */
exports.createCommissionPayment = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const technicianId = Number(req.params.id);
    const { amount, orderServiceId, notes } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!['ADMIN', 'TENANT_ADMIN', 'FINANCEIRO'].includes(req.user?.role)) {
      return res.status(403).json({ error: 'Acesso negado' });
    }

    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Valor deve ser maior que zero' });
    }

    // ✅ Verificar se técnico pertence ao tenant
    const technician = await prisma.user.findFirst({
      where: { id: technicianId, tenantId }
    });

    if (!technician) {
      return res.status(404).json({ error: 'Técnico não encontrado' });
    }

    // ✅ Se informou orderServiceId, validar se pertence ao tenant
    if (orderServiceId) {
      const order = await prisma.orderService.findFirst({
        where: { id: Number(orderServiceId), tenantId }
      });

      if (!order) {
        return res.status(404).json({ error: 'Ordem de serviço não encontrada' });
      }
    }

    const payment = await prisma.commissionPayment.create({
      data: {
        technicianId,
        amount: Number(amount),
        orderServiceId: orderServiceId ? Number(orderServiceId) : null,
        notes: notes || null,
        paidAt: new Date(),
        createdAt: new Date()
      }
    });

    res.status(201).json({
      id: payment.id,
      amount: payment.amount,
      paidAt: payment.paidAt,
      orderServiceId: payment.orderServiceId,
      notes: payment.notes
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao registrar pagamento de comissão',
      details: err.message 
    });
  }
};

/**
 * GET /commission/technicians/:id/payments
 * Listar pagamentos de comissão
 */
exports.listCommissionPayments = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const technicianId = Number(req.params.id);
    const { from, to } = req.query;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se técnico pertence ao tenant
    const technician = await prisma.user.findFirst({
      where: { id: technicianId, tenantId }
    });

    if (!technician) {
      return res.status(404).json({ error: 'Técnico não encontrado' });
    }

    const dateFilter = {};
    if (from || to) {
      dateFilter.paidAt = {};
      if (from) dateFilter.paidAt.gte = new Date(from);
      if (to) {
        const endDate = new Date(to);
        endDate.setHours(23, 59, 59, 999);
        dateFilter.paidAt.lte = endDate;
      }
    }

    const payments = await prisma.commissionPayment.findMany({
      where: {
        technicianId,
        ...dateFilter
      },
      orderBy: { paidAt: 'desc' },
      select: {
        id: true,
        amount: true,
        paidAt: true,
        notes: true,
        orderServiceId: true
      }
    });

    res.json(payments);
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao listar pagamentos de comissão',
      details: err.message 
    });
  }
};

/**
 * GET /commission/technicians/:id/report
 * Relatório detalhado de comissão (JSON)
 */
exports.getTechnicianCommissionReport = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const technicianId = Number(req.params.id);
    const { from, to } = req.query;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se técnico pertence ao tenant
    const technician = await prisma.user.findFirst({
      where: { id: technicianId, tenantId },
      select: {
        id: true,
        name: true,
        commissionPercent: true,
        commissionFixed: true
      }
    });

    if (!technician) {
      return res.status(404).json({ error: 'Técnico não encontrado' });
    }

    const dateFilter = {};
    if (from || to) {
      dateFilter.createdAt = {};
      if (from) dateFilter.createdAt.gte = new Date(from);
      if (to) {
        const endDate = new Date(to);
        endDate.setHours(23, 59, 59, 999);
        dateFilter.createdAt.lte = endDate;
      }
    }

    // ✅ Buscar OS do técnico no tenant
    const orders = await prisma.orderService.findMany({
      where: {
        tenantId,
        assignedTo: technicianId,
        billingValue: { not: null },
        ...dateFilter
      },
      select: {
        id: true,
        number: true,
        status: true,
        billingValue: true,
        createdAt: true,
        client: { select: { name: true } }
      },
      orderBy: { createdAt: 'desc' }
    });

    const ordersWithCommission = orders.map(os => {
      let commission = 0;
      if (technician.commissionPercent) {
        commission += (os.billingValue || 0) * technician.commissionPercent;
      }
      if (technician.commissionFixed) {
        commission += technician.commissionFixed;
      }
      return { ...os, commission };
    });

    // ✅ Buscar pagamentos
    const payments = await prisma.commissionPayment.findMany({
      where: {
        technicianId,
        ...(from || to
          ? {
              paidAt: {
                gte: from ? new Date(from) : undefined,
                lte: to ? new Date(to) : undefined
              }
            }
          : {})
      },
      orderBy: { paidAt: 'desc' }
    });

    const totalCommission = ordersWithCommission.reduce(
      (sum, os) => sum + os.commission,
      0
    );
    const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
    const balance = totalCommission - totalPaid;

    res.json({
      technician,
      period: { from: from || null, to: to || null },
      totals: {
        totalCommission: parseFloat(totalCommission.toFixed(2)),
        totalPaid: parseFloat(totalPaid.toFixed(2)),
        balance: parseFloat(balance.toFixed(2))
      },
      orders: ordersWithCommission.map(o => ({
        id: o.id,
        number: o.number,
        client: o.client?.name,
        status: o.status,
        billingValue: parseFloat((o.billingValue || 0).toFixed(2)),
        commission: parseFloat(o.commission.toFixed(2)),
        createdAt: o.createdAt
      })),
      payments: payments.map(p => ({
        id: p.id,
        amount: parseFloat(p.amount.toFixed(2)),
        paidAt: p.paidAt,
        notes: p.notes,
        orderServiceId: p.orderServiceId
      }))
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao gerar relatório de comissão',
      details: err.message 
    });
  }
};

/**
 * GET /commission/technicians/:id/report/pdf
 * Gerar relatório de comissão em PDF
 */
exports.getTechnicianCommissionReportPDF = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const technicianId = Number(req.params.id);
    const { from, to } = req.query;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se técnico pertence ao tenant
    const technician = await prisma.user.findFirst({
      where: { id: technicianId, tenantId },
      select: {
        id: true,
        name: true,
        email: true,
        commissionPercent: true,
        commissionFixed: true
      }
    });

    if (!technician) {
      return res.status(404).json({ error: 'Técnico não encontrado' });
    }

    const dateFilter = {};
    if (from || to) {
      dateFilter.createdAt = {};
      if (from) dateFilter.createdAt.gte = new Date(from);
      if (to) {
        const endDate = new Date(to);
        endDate.setHours(23, 59, 59, 999);
        dateFilter.createdAt.lte = endDate;
      }
    }

    // ✅ Buscar OS do técnico no tenant
    const orders = await prisma.orderService.findMany({
      where: {
        tenantId,
        assignedTo: technicianId,
        billingValue: { not: null },
        ...dateFilter
      },
      select: {
        id: true,
        number: true,
        status: true,
        billingValue: true,
        createdAt: true
      },
      orderBy: { createdAt: 'desc' }
    });

    const ordersWithCommission = orders.map(os => {
      let commission = 0;
      if (technician.commissionPercent) {
        commission += (os.billingValue || 0) * technician.commissionPercent;
      }
      if (technician.commissionFixed) {
        commission += technician.commissionFixed;
      }
      return { ...os, commission };
    });

    // ✅ Buscar pagamentos
    const payments = await prisma.commissionPayment.findMany({
      where: {
        technicianId,
        ...(from || to
          ? {
              paidAt: {
                gte: from ? new Date(from) : undefined,
                lte: to ? new Date(to) : undefined
              }
            }
          : {})
      },
      orderBy: { paidAt: 'desc' }
    });

    const totalCommission = ordersWithCommission.reduce(
      (sum, os) => sum + os.commission,
      0
    );
    const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
    const balance = totalCommission - totalPaid;

    // ============ GERAR PDF ============
    const doc = new PDFDocument({
      margin: 40,
      size: 'A4'
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="comissao-${technician.id}-${new Date().getTime()}.pdf"`
    );

    doc.pipe(res);

    // CABEÇALHO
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
      .text('StoneFlow ERP - Sistema de Gestão', 40, 60);

    let yPos = 130;

    // DADOS DO TÉCNICO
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
      `Comissão: ${((technician.commissionPercent || 0) * 100).toFixed(1)}% | Fixo: R$ ${(technician.commissionFixed || 0).toFixed(2)}`,
      40,
      yPos
    );

    yPos += 30;

    // PERÍODO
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
        `De: ${from ? new Date(from).toLocaleDateString('pt-BR') : 'Sem restrição'}`,
        40,
        yPos
      );

    yPos += 16;
    doc.text(
      `Até: ${to ? new Date(to).toLocaleDateString('pt-BR') : 'Sem restrição'}`,
      40,
      yPos
    );

    yPos += 35;

    // CARDS DE TOTAIS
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
        width: cardWidth - 20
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

    // TABELA DE ORDENS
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
      comissao: { x: tableLeft + 320, width: 120 }
    };

    // Cabeçalho tabela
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
      align: 'right'
    });
    doc.text('Comissão (R$)', cols.comissao.x, yPos + 5, {
      width: cols.comissao.width,
      align: 'right'
    });

    yPos += 30;

    doc
      .fontSize(10)
      .font('Helvetica')
      .fillColor('#374151');

    let rowIndex = 0;
    ordersWithCommission.forEach(os => {
      if (yPos > 700) {
        doc.addPage();
        yPos = 40;
      }

      if (rowIndex % 2 === 0) {
        doc.fillColor('#f9fafb').rect(tableLeft, yPos - 5, tableWidth, 20).fill();
      }

      doc.fillColor('#374151');

      doc.text(os.number, cols.numero.x, yPos, { width: cols.numero.width });
      doc.text(os.status, cols.status.x, yPos, { width: cols.status.width });
      doc.text(
        new Date(os.createdAt).toLocaleDateString('pt-BR'),
        cols.data.x,
        yPos,
        { width: cols.data.width }
      );
      doc.text(os.billingValue?.toFixed(2) || '0.00', cols.valor.x, yPos, {
        width: cols.valor.width,
        align: 'right'
      });
      doc.text(os.commission.toFixed(2), cols.comissao.x, yPos, {
        width: cols.comissao.width,
        align: 'right'
      });

      yPos += 20;
      rowIndex += 1;
    });

    yPos += 30;

    // TABELA DE PAGAMENTOS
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
      obs: { x: tableLeft + 250, width: 260 }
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
      align: 'right'
    });
    doc.text('OS', payCols.os.x, yPos + 5, { width: payCols.os.width });
    doc.text('Observação', payCols.obs.x, yPos + 5, { width: payCols.obs.width });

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
      payments.forEach(p => {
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
          align: 'right'
        });
        doc.text(p.orderServiceId?.toString() || '-', payCols.os.x, yPos, {
          width: payCols.os.width
        });
        doc.text(p.notes || '-', payCols.obs.x, yPos, {
          width: payCols.obs.width
        });

        yPos += 20;
        rowIndex += 1;
      });
    }

    // RODAPÉ
    doc
      .fontSize(8)
      .fillColor('#9ca3af')
      .text(
        `Gerado em ${new Date().toLocaleString('pt-BR')} | StoneFlow ERP`,
        40,
        doc.page.height - 40,
        { align: 'center' }
      );

    doc.end();
  } catch (err) {
    console.error(err);
    res.status(500).json({
      error: 'Erro ao gerar relatório PDF',
      details: err.message
    });
  }
};
