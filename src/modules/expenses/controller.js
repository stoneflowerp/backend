// controllers/expenseController.js

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// ============== HELPER FUNCTIONS ==============

/**
 * Converte valor para número ou null
 */
function toNumber(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : null;
}

/**
 * Converte data string para Date ou null
 */
function toDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return isNaN(date.getTime()) ? null : date;
}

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
 * GET /expenses/getAllExpenses
 * Retorna todas as despesas com filtros opcionais
 * Query params: orderId, category, startDate, endDate, approved
 */
exports.getAllExpenses = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const { orderId, category, startDate, endDate, approved } = req.query;
    const where = { orderService: { tenantId } }; // ✅ Filtrar por tenant

    if (orderId) {
      where.orderServiceId = Number(orderId);
    }

    if (category) {
      where.category = category;
    }

    if (approved !== undefined) {
      where.approved = approved === 'true';
    }

    if (startDate || endDate) {
      where.date = {};
      if (startDate) {
        where.date.gte = toDate(startDate) || new Date('1970-01-01');
      }
      if (endDate) {
        const end = toDate(endDate);
        if (end) {
          end.setHours(23, 59, 59, 999);
          where.date.lte = end;
        }
      }
    }

    const expenses = await prisma.expense.findMany({
      where,
      include: {
        orderService: {
          select: {
            id: true,
            number: true,
            tenantId: true,
            client: { select: { name: true } }
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    return res.json(expenses);
  } catch (err) {
    console.error(err);
    res.status(400).json({
      error: 'Erro ao listar despesas.',
      detail: err?.message || err
    });
  }
};

/**
 * GET /expenses/:id
 * Retorna uma despesa específica por ID
 */
exports.getExpense = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const id = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (isNaN(id)) {
      return res.status(400).json({ error: 'ID inválido.' });
    }

    const expense = await prisma.expense.findFirst({
      where: {
        id,
        orderService: { tenantId } // ✅ Garantir isolamento por tenant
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

    if (!expense) {
      return res.status(404).json({ error: 'Despesa não encontrada.' });
    }

    return res.json(expense);
  } catch (err) {
    console.error(err);
    res.status(400).json({
      error: 'Erro ao buscar despesa.',
      detail: err?.message || err
    });
  }
};

/**
 * GET /expenses/order/:orderId
 * Retorna todas as despesas de uma ordem de serviço
 */
exports.getExpensesByOrder = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { id } = req.params;
    const osId = Number(id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (isNaN(osId)) {
      return res.status(400).json({ error: 'orderId inválido.' });
    }

    // ✅ Verificar se ordem existe e pertence ao tenant
    const order = await prisma.orderService.findFirst({
      where: {
        id: osId,
        tenantId
      },
      select: { 
        id: true, 
        number: true, 
        tenantId: true,
        client: { select: { name: true } } 
      }
    });

    if (!order) {
      return res.status(404).json({ error: 'Ordem de serviço não encontrada.' });
    }

    const expenses = await prisma.expense.findMany({
      where: { orderServiceId: osId },
      orderBy: { date: 'desc' }
    });

    // Calcular totais
    const totalExpenses = expenses.reduce((sum, exp) => sum + exp.amount, 0);
    const approvedExpenses = expenses.filter(e => e.approved).reduce((sum, exp) => sum + exp.amount, 0);
    const pendingExpenses = expenses.filter(e => !e.approved).reduce((sum, exp) => sum + exp.amount, 0);

    return res.json({
      order,
      expenses,
      summary: {
        totalExpenses,
        approvedExpenses,
        pendingExpenses,
        totalCount: expenses.length,
        approvedCount: expenses.filter(e => e.approved).length,
        pendingCount: expenses.filter(e => !e.approved).length,
        formattedTotal: formatCurrency(totalExpenses),
        formattedApproved: formatCurrency(approvedExpenses),
        formattedPending: formatCurrency(pendingExpenses)
      }
    });
  } catch (err) {
    console.error(err);
    res.status(400).json({
      error: 'Erro ao buscar despesas da ordem.',
      detail: err?.message || err
    });
  }
};

/**
 * POST /expenses/createExpense
 * Cria uma nova despesa
 */
exports.createExpense = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { orderServiceId, description, amount, date, category, receiptUrl } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // Validações
    if (!orderServiceId) {
      return res.status(400).json({ error: 'orderServiceId é obrigatório.' });
    }

    if (typeof description !== 'string' || description.trim() === '') {
      return res.status(400).json({ error: 'description é obrigatório.' });
    }

    const amountNum = toNumber(amount);
    if (!amountNum || amountNum <= 0) {
      return res.status(400).json({ error: 'amount deve ser um número positivo.' });
    }

    // ✅ Verificar se ordem existe e pertence ao tenant
    const order = await prisma.orderService.findFirst({
      where: {
        id: Number(orderServiceId),
        tenantId
      }
    });

    if (!order) {
      return res.status(404).json({ error: 'Ordem de serviço não encontrada.' });
    }

    if (date && !toDate(date)) return res.status(400).json({error:'Data inválida'});
    const expense = await prisma.expense.create({
      data: {
        orderServiceId: Number(orderServiceId),
        description: description.trim(),
        amount: amountNum,
        date: toDate(date) || new Date(),
        category: category || null,
        receiptUrl: receiptUrl || null,
        registeredBy: req.user?.id || null,
        approved: false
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

    return res.status(201).json(expense);
  } catch (err) {
    console.error(err);
    res.status(400).json({
      error: 'Erro ao criar despesa.',
      detail: err?.message || err
    });
  }
};

/**
 * PUT /expenses/updateExpense/:id
 * Atualiza uma despesa existente
 */
exports.updateExpense = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const id = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (isNaN(id)) {
      return res.status(400).json({ error: 'ID inválido.' });
    }

    // ✅ Verificar se despesa pertence ao tenant
    const existingExpense = await prisma.expense.findFirst({
      where: {
        id,
        orderService: { tenantId }
      }
    });

    if (!existingExpense) {
      return res.status(404).json({ error: 'Despesa não encontrada.' });
    }

    const { description, amount, date, category, receiptUrl, approved } = req.body;

    // Validações
    if (description !== undefined && (typeof description !== 'string' || description.trim().length === 0)) {
      return res.status(400).json({ error: 'description não pode estar vazio.' });
    }

    if (amount !== undefined) {
      const amountNum = toNumber(amount);
      if (amountNum === null || amountNum <= 0) {
        return res.status(400).json({ error: 'amount deve ser um número positivo.' });
      }
    }

    if (date !== undefined && !toDate(date)) return res.status(400).json({error:'Data inválida'});
    if (approved !== undefined) return res.status(400).json({error:'Use as ações de aprovar ou desaprovar para alterar a aprovação'});
    if (existingExpense.approved) return res.status(409).json({error:'Desaprove a despesa antes de editá-la'});
    const updateData = {
      ...(description && { description: description.trim() }),
      ...(amount !== undefined && { amount: toNumber(amount) }),
      ...(date !== undefined && { date: toDate(date) }),
      ...(category !== undefined && { category: category || null }),
      ...(receiptUrl !== undefined && { receiptUrl: receiptUrl || null }),
      ...(approved !== undefined && { approved })
    };

    const updated = await prisma.expense.update({
      where: { id },
      data: updateData,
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

    return res.json(updated);
  } catch (err) {
    console.error(err);
    if (err.code === 'P2025') {
      return res.status(404).json({ error: 'Despesa não encontrada.' });
    }
    res.status(400).json({
      error: 'Erro ao atualizar despesa.',
      detail: err?.message || err
    });
  }
};

/**
 * DELETE /expenses/deleteExpense/:id
 * Deleta uma despesa
 */
exports.deleteExpense = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const id = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (isNaN(id)) {
      return res.status(400).json({ error: 'ID inválido.' });
    }

    // ✅ Verificar se despesa pertence ao tenant
    const expense = await prisma.expense.findFirst({
      where: {
        id,
        orderService: { tenantId }
      }
    });

    if (!expense) {
      return res.status(404).json({ error: 'Despesa não encontrada.' });
    }

    // Não permitir deletar despesas aprovadas
    if (expense.approved) {
      return res.status(400).json({
        error: 'Não é possível deletar despesas aprovadas.',
        message: 'Você pode desaprovar a despesa primeiro se precisar removê-la.'
      });
    }

    await prisma.expense.delete({
      where: { id }
    });

    return res.json({
      success: true,
      message: 'Despesa deletada com sucesso.'
    });
  } catch (err) {
    console.error(err);
    if (err.code === 'P2025') {
      return res.status(404).json({ error: 'Despesa não encontrada.' });
    }
    res.status(400).json({
      error: 'Erro ao deletar despesa.',
      detail: err?.message || err
    });
  }
};

/**
 * PUT /expenses/approveExpense/:id
 * Aprova uma despesa
 */
exports.approveExpense = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const id = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (isNaN(id)) {
      return res.status(400).json({ error: 'ID inválido.' });
    }

    // ✅ Verificar se despesa pertence ao tenant
    const expense = await prisma.expense.findFirst({
      where: {
        id,
        orderService: { tenantId }
      }
    });

    if (!expense) {
      return res.status(404).json({ error: 'Despesa não encontrada.' });
    }

    if (expense.approved) {
      return res.status(400).json({
        error: 'Despesa já está aprovada.',
        message: 'Esta despesa já foi aprovada anteriormente.'
      });
    }

    const updated = await prisma.expense.update({
      where: { id },
      data: { approved: true, approvedBy: req.user.id, approvedAt: new Date() },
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

    return res.json(updated);
  } catch (err) {
    console.error(err);
    if (err.code === 'P2025') {
      return res.status(404).json({ error: 'Despesa não encontrada.' });
    }
    res.status(400).json({
      error: 'Erro ao aprovar despesa.',
      detail: err?.message || err
    });
  }
};

/**
 * PUT /expenses/disapproveExpense/:id
 * Desaprova uma despesa
 */
exports.disapproveExpense = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const id = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (isNaN(id)) {
      return res.status(400).json({ error: 'ID inválido.' });
    }

    // ✅ Verificar se despesa pertence ao tenant
    const expense = await prisma.expense.findFirst({
      where: {
        id,
        orderService: { tenantId }
      }
    });

    if (!expense) {
      return res.status(404).json({ error: 'Despesa não encontrada.' });
    }

    if (!expense.approved) {
      return res.status(400).json({
        error: 'Despesa já está desaprovada.',
        message: 'Esta despesa ainda não foi aprovada.'
      });
    }

    const updated = await prisma.expense.update({
      where: { id },
      data: { approved: false, approvedBy: null, approvedAt: null },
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

    return res.json(updated);
  } catch (err) {
    console.error(err);
    if (err.code === 'P2025') {
      return res.status(404).json({ error: 'Despesa não encontrada.' });
    }
    res.status(400).json({
      error: 'Erro ao desaprovar despesa.',
      detail: err?.message || err
    });
  }
};

/**
 * GET /expenses/summary
 * Retorna resumo de despesas por categoria e período
 */
exports.getExpensesSummary = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { startDate, endDate, approved } = req.query;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const where = {
      orderService: { tenantId } // ✅ Filtrar por tenant
    };

    if (startDate || endDate) {
      where.date = {};
      if (startDate) {
        where.date.gte = toDate(startDate) || new Date('1970-01-01');
      }
      if (endDate) {
        const end = toDate(endDate);
        if (end) {
          end.setHours(23, 59, 59, 999);
          where.date.lte = end;
        }
      }
    }

    if (approved !== undefined) {
      where.approved = approved === 'true';
    }

    const expenses = await prisma.expense.findMany({
      where,
      include: {
        orderService: {
          select: { id: true, number: true, tenantId: true }
        }
      }
    });

    // Agrupar por categoria
    const byCategory = {};
    let totalAmount = 0;
    let approvedAmount = 0;

    expenses.forEach(exp => {
      const cat = exp.category || 'Sem categoria';
      if (!byCategory[cat]) {
        byCategory[cat] = { total: 0, count: 0, approved: 0 };
      }
      byCategory[cat].total += exp.amount;
      byCategory[cat].count += 1;
      if (exp.approved) {
        byCategory[cat].approved += exp.amount;
      }

      totalAmount += exp.amount;
      if (exp.approved) {
        approvedAmount += exp.amount;
      }
    });

    return res.json({
      period: {
        startDate: startDate || null,
        endDate: endDate || null
      },
      summary: {
        totalAmount,
        approvedAmount,
        pendingAmount: totalAmount - approvedAmount,
        totalCount: expenses.length,
        approvedCount: expenses.filter(e => e.approved).length,
        pendingCount: expenses.filter(e => !e.approved).length,
        formattedTotal: formatCurrency(totalAmount),
        formattedApproved: formatCurrency(approvedAmount),
        formattedPending: formatCurrency(totalAmount - approvedAmount)
      },
      byCategory: Object.entries(byCategory).map(([category, data]) => ({
        category,
        total: data.total,
        count: data.count,
        approved: data.approved,
        formattedTotal: formatCurrency(data.total),
        formattedApproved: formatCurrency(data.approved)
      }))
    });
  } catch (err) {
    console.error(err);
    res.status(400).json({
      error: 'Erro ao obter resumo de despesas.',
      detail: err?.message || err
    });
  }
};

/**
 * GET /expenses/categories
 * Retorna lista de categorias únicas do tenant
 */
exports.getCategories = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const categories = await prisma.expense.findMany({
      where: {
        orderService: { tenantId }, // ✅ Filtrar por tenant
        category: { not: null }
      },
      select: { category: true },
      distinct: ['category']
    });

    const uniqueCategories = categories
      .map(c => c.category)
      .filter(c => c !== null)
      .sort();

    return res.json(uniqueCategories);
  } catch (err) {
    console.error(err);
    res.status(400).json({
      error: 'Erro ao listar categorias.',
      detail: err?.message || err
    });
  }
};
