const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const bcrypt = require('bcrypt');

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
          commissionPercent !== undefined && commissionPercent !== null && commissionPercent !== ''
            ? Number(commissionPercent) // se você já converteu para 0.1 no front
            : null,
        commissionFixed:
          commissionFixed !== undefined && commissionFixed !== null && commissionFixed !== ''
            ? Number(commissionFixed)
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
        commissionPercent !== undefined && commissionPercent !== null && commissionPercent !== ''
          ? Number(commissionPercent) // ou Number(commissionPercent) / 100, se mandar “10”
          : null,
      commissionFixed:
        commissionFixed !== undefined && commissionFixed !== null && commissionFixed !== ''
          ? Number(commissionFixed)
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
        commissionPercent: commissionPercent !== undefined ? Number(commissionPercent) : null,
        commissionFixed: commissionFixed !== undefined ? Number(commissionFixed) : null,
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
