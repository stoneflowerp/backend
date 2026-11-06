// controllers/settingsController.js

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

/**
 * GET /settings/os-numbering
 * Retorna configurações de numeração de OS do tenant
 */
exports.getOsNumberingSettings = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const keys = ['OS_PHYSICAL_AUTO', 'OS_PHYSICAL_NEXT'];

    // ✅ Filtrar por tenant
    const rows = await prisma.systemSetting.findMany({
      where: {
        tenantId,
        key: { in: keys }
      }
    });

    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));

    res.json({
      auto: map.OS_PHYSICAL_AUTO === 'true',
      next: map.OS_PHYSICAL_NEXT ? Number(map.OS_PHYSICAL_NEXT) : null,
      tenantId
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao buscar configurações de numeração',
      details: err.message 
    });
  }
};

/**
 * PUT /settings/os-numbering
 * Atualiza configurações de numeração de OS
 */
exports.updateOsNumberingSettings = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { auto, next } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!['ADMIN', 'TENANT_ADMIN'].includes(req.user?.role)) {
      return res.status(403).json({ error: 'Acesso negado' });
    }

    // Validações
    if (auto !== undefined && typeof auto !== 'boolean') {
      return res.status(400).json({ error: 'auto deve ser booleano' });
    }

    if (next !== undefined && next !== null && (!Number.isSafeInteger(next) || next < 1)) {
      return res.status(400).json({ error: 'next deve ser um número positivo' });
    }

    // ✅ Usar transação para garantir consistência
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM tenants WHERE id=${tenantId} FOR UPDATE`;
      if (auto !== undefined) {
        await tx.systemSetting.upsert({
          where: { tenantId_key: { key: 'OS_PHYSICAL_AUTO', tenantId } },
          update: { value: String(!!auto) },
          create: {
            key: 'OS_PHYSICAL_AUTO',
            value: String(!!auto),
            tenantId // ✅ Adicionar tenantId
          }
        });
      }

      if (next !== undefined && next !== null) {
        await tx.systemSetting.upsert({
          where: { tenantId_key: { key: 'OS_PHYSICAL_NEXT', tenantId } },
          update: { value: String(next) },
          create: {
            key: 'OS_PHYSICAL_NEXT',
            value: String(next),
            tenantId // ✅ Adicionar tenantId
          }
        });
      }
    });

    res.json({ 
      ok: true, 
      message: 'Configurações de numeração atualizadas com sucesso',
      auto: auto !== undefined ? auto : undefined,
      next: next !== undefined ? next : undefined
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao salvar configurações de numeração',
      details: err.message 
    });
  }
};

/**
 * GET /settings/general
 * Retorna configurações gerais do tenant
 */
exports.getGeneralSettings = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const settings = await prisma.systemSetting.findMany({
      where: { tenantId },
      select: {
        key: true,
        value: true,
        description: true
      }
    });

    const settingsMap = {};
    settings.forEach(s => {
      settingsMap[s.key] = {
        value: s.value,
        description: s.description
      };
    });

    res.json(settingsMap);
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao buscar configurações gerais',
      details: err.message 
    });
  }
};

/**
 * PUT /settings/general
 * Atualiza configurações gerais do tenant
 */
exports.updateGeneralSettings = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!['ADMIN', 'TENANT_ADMIN'].includes(req.user?.role)) {
      return res.status(403).json({ error: 'Acesso negado' });
    }

    const { settings } = req.body;

    if (!settings || typeof settings !== 'object') {
      return res.status(400).json({ error: 'settings deve ser um objeto' });
    }

    // ✅ Usar transação para atualizar múltiplas configurações
    await prisma.$transaction(async (tx) => {
      for (const [key, value] of Object.entries(settings)) {
        // Validar key (apenas permitir chaves conhecidas)
        const allowedKeys = [
          'COMPANY_NAME',
          'COMPANY_EMAIL',
          'COMPANY_PHONE',
          'TIMEZONE',
          'LANGUAGE',
          'TAX_RATE',
          'CURRENCY',
          'DATE_FORMAT',
          'TIME_FORMAT'
        ];

        if (!allowedKeys.includes(key)) {
          throw new Error(`Chave não permitida: ${key}`);
        }

        await tx.systemSetting.upsert({
          where: { tenantId_key: { key, tenantId } },
          update: { value: String(value) },
          create: {
            key,
            value: String(value),
            tenantId
          }
        });
      }
    });

    res.json({ 
      ok: true,
      message: 'Configurações gerais atualizadas com sucesso'
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao salvar configurações gerais',
      details: err.message 
    });
  }
};

/**
 * GET /settings/tenant
 * Retorna informações do tenant
 */
exports.getTenantInfo = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        name: true,
        companyName: true,
        companyDocument: true,
        companyEmail: true,
        companyPhone: true,
        timezone: true,
        language: true,
        domain: true,
        subdomain: true,
        logoUrl: true,
        createdAt: true,
        plan: true,
        status: true
      }
    });

    if (!tenant) {
      return res.status(404).json({ error: 'Tenant não encontrado' });
    }

    res.json(tenant);
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao buscar informações do tenant',
      details: err.message 
    });
  }
};

/**
 * PUT /settings/tenant
 * Atualiza informações do tenant
 */
exports.updateTenantInfo = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!['ADMIN', 'TENANT_ADMIN'].includes(req.user?.role)) {
      return res.status(403).json({ error: 'Acesso negado' });
    }

    const {
      name,
      companyName,
      companyEmail,
      companyPhone,
      timezone,
      language,
      logoUrl
    } = req.body;

    // ✅ Remover campos que não devem ser alterados
    const updateData = {};

    if (name !== undefined) updateData.name = name;
    if (companyName !== undefined) updateData.companyName = companyName;
    if (companyEmail !== undefined) updateData.companyEmail = companyEmail;
    if (companyPhone !== undefined) updateData.companyPhone = companyPhone;
    if (timezone !== undefined) updateData.timezone = timezone;
    if (language !== undefined) updateData.language = language;
    if (logoUrl !== undefined) updateData.logoUrl = logoUrl;

    const updated = await prisma.tenant.update({
      where: { id: tenantId },
      data: updateData,
      select: {
        id: true,
        name: true,
        companyName: true,
        companyEmail: true,
        companyPhone: true,
        timezone: true,
        language: true,
        logoUrl: true
      }
    });

    res.json({
      message: 'Informações do tenant atualizadas com sucesso',
      tenant: updated
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao atualizar informações do tenant',
      details: err.message 
    });
  }
};

/**
 * GET /settings/usage
 * Retorna estatísticas de uso do tenant
 */
exports.getTenantUsage = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const [
      userCount,
      clientCount,
      orderCount,
      invoiceCount,
      expenseCount,
      serviceCount
    ] = await Promise.all([
      prisma.user.count({ where: { tenantId } }),
      prisma.client.count({ where: { tenantId } }),
      prisma.orderService.count({ where: { tenantId } }),
      prisma.invoice.count({ where: { orderService: { tenantId } } }),
      prisma.expense.count({ where: { orderService: { tenantId } } }),
      prisma.service.count({ where: { tenantId } })
    ]);

    res.json({
      usage: {
        users: userCount,
        clients: clientCount,
        orders: orderCount,
        invoices: invoiceCount,
        expenses: expenseCount,
        services: serviceCount
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao obter estatísticas de uso',
      details: err.message 
    });
  }
};

/**
 * POST /settings/reset-numbering
 * Reseta o contador de numeração de OS
 */
exports.resetOsNumbering = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { startFrom = 1 } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (req.user?.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Acesso negado' });
    }

    if (startFrom < 1) {
      return res.status(400).json({ error: 'startFrom deve ser maior que 0' });
    }

    await prisma.systemSetting.upsert({
      where: { tenantId_key: { key: 'OS_PHYSICAL_NEXT', tenantId } },
      update: { value: String(startFrom) },
      create: {
        key: 'OS_PHYSICAL_NEXT',
        value: String(startFrom),
        tenantId
      }
    });

    res.json({
      ok: true,
      message: `Numeração de OS resetada para começar em ${startFrom}`
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ 
      error: 'Erro ao resetar numeração',
      details: err.message 
    });
  }
};
