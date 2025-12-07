const { prisma } = require('../../utils/prisma');

// ✅ Cria OS a partir de oportunidade GANHA (multi-tenant)
const createOrderFromOpportunity = async (opportunity, tenantId) => {
  try {
    console.log('🎯 Automação: Criando OS para oportunidade GANHA:', opportunity.id);

    let clientId = null;
    let clientName = 'Cliente da Oportunidade';

    // 1️⃣ Se a oportunidade tem clientId direto
    if (opportunity.clientId) {
      clientId = opportunity.clientId;
      const client = await prisma.client.findFirst({
        where: { id: clientId, tenantId },
        select: { name: true },
      });
      if (client) clientName = client.name;
    } else if (opportunity.leadId) {
      const lead = await prisma.lead.findFirst({
        where: { id: opportunity.leadId, tenantId },
        include: {
          client: {
            select: { id: true, name: true },
          },
        },
      });

      if (lead?.client) {
        clientId = lead.client.id;
        clientName = lead.client.name;
      } else if (lead?.clientId) {
        clientId = lead.clientId;
        const client = await prisma.client.findFirst({
          where: { id: clientId, tenantId },
          select: { name: true },
        });
        if (client) clientName = client.name;
      } else if (lead?.company) {
        console.log('⚠️ Lead não tem cliente, criando cliente genérico...');
        const newClient = await prisma.client.create({
          data: {
            tenantId, // 🔑
            name: lead.company || 'Cliente Importado',
            email: lead.email || '',
            phone: lead.phone || '',
          },
        });
        clientId = newClient.id;
        clientName = newClient.name;
        console.log('✅ Cliente criado automaticamente:', clientName);
      }
    }

    if (!clientId) {
      console.error('❌ Dados da Opportunity:', {
        id: opportunity.id,
        clientId: opportunity.clientId,
        leadId: opportunity.leadId,
        title: opportunity.title,
      });
      throw new Error(
        'Não foi possível criar OS: Opportunity/Lead não tem cliente vinculado ao tenant.'
      );
    }

    const lastOrder = await prisma.orderService.findFirst({
      where: { tenantId }, // 🔑 numeração por tenant
      orderBy: { id: 'desc' },
      select: { number: true },
    });

    const lastNumber = lastOrder?.number ? parseInt(lastOrder.number.split('-')[1]) : 0;
    const orderNumber = `OS-${String(lastNumber + 1).padStart(6, '0')}`;

    console.log('📝 Criando OS:', {
      number: orderNumber,
      clientId,
      clientName,
      title: opportunity.title,
    });

    const orderService = await prisma.orderService.create({
      data: {
        tenantId, // 🔑
        number: orderNumber,
        clientId,
        description:
          opportunity.title +
          (opportunity.description ? ` - ${opportunity.description}` : ''),
        status: 'OPEN',
        opportunityId: opportunity.id,
      },
    });

    console.log('✅ OS criada automaticamente:', orderService.number, 'para cliente:', clientName);

    return orderService;
  } catch (err) {
    console.error('❌ Erro ao criar OS automaticamente:', err);
    throw new Error(`Erro ao criar OS: ${err.message}`);
  }
};

// ✅ AUTOMAÇÃO: update com tenant
exports.updateOpportunity = async (id, data, tenantId) => {
  try {
    const updateData = Object.fromEntries(
      Object.entries(data).filter(([, v]) => v !== undefined && v !== null)
    );

    const opportunity = await prisma.opportunity.update({
      where: { id },
      data: updateData,
      include: {
        lead: true,
        vendor: true,
      },
    });

    // segurança extra: garantir que pertence ao tenant
    if (opportunity.tenantId !== tenantId) {
      throw new Error('Oportunidade não pertence ao tenant atual');
    }

    if (updateData.stage === 'GANHA') {
      console.log('🚀 Disparando automação: GANHA → Criar OS');
      try {
        const order = await createOrderFromOpportunity(opportunity, tenantId);
        console.log('✅ OS criada com sucesso:', order.number);
      } catch (err) {
        console.error('⚠️ Aviso: Falha ao criar OS automático:', err.message);
      }
    }

    if (updateData.stage === 'PERDIDA') {
      console.log('❌ Oportunidade marcada como perdida');
    }

    return opportunity;
  } catch (err) {
    throw new Error(`Erro ao atualizar oportunidade: ${err.message}`);
  }
};

// ✅ Buscar oportunidades com filtros
exports.getOpportunities = async (filters = {}, tenantId) => {
  try {
    const where = { ...filters, tenantId };

    const opportunities = await prisma.opportunity.findMany({
      where,
      include: {
        lead: true,
        vendor: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return opportunities;
  } catch (err) {
    throw new Error(`Erro ao buscar oportunidades: ${err.message}`);
  }
};

// ✅ Buscar oportunidade por ID
exports.getOpportunityById = async (id, tenantId) => {
  try {
    const opportunity = await prisma.opportunity.findFirst({
      where: { id, tenantId },
      include: {
        lead: true,
        vendor: true,
        orders: true,
      },
    });

    return opportunity;
  } catch (err) {
    throw new Error(`Erro ao buscar oportunidade: ${err.message}`);
  }
};

// ✅ Criar oportunidade
exports.createOpportunity = async (data) => {
  try {
    const opportunity = await prisma.opportunity.create({
      data: {
        tenantId: data.tenantId,
        leadId: data.leadId,
        title: data.title,
        description: data.description || null,
        value: data.value,
        probability: data.probability || 50,
        stage: data.stage || 'PROSPECCAO',
        vendorId: data.vendorId || null,
        accountId: data.accountId || null,
      },
      include: {
        lead: true,
        vendor: true,
      },
    });

    return opportunity;
  } catch (err) {
    throw new Error(`Erro ao criar oportunidade: ${err.message}`);
  }
};

// ✅ Deletar oportunidade
exports.deleteOpportunity = async (id, tenantId) => {
  try {
    const deleted = await prisma.opportunity.delete({
      where: { id },
    });

    if (deleted.tenantId !== tenantId) {
      throw new Error('Oportunidade não pertence ao tenant atual');
    }

    return deleted;
  } catch (err) {
    throw new Error(`Erro ao deletar oportunidade: ${err.message}`);
  }
};

// ✅ Buscar oportunidades por vendedor
exports.getOpportunitiesByVendor = async (vendorId, tenantId) => {
  try {
    const opportunities = await prisma.opportunity.findMany({
      where: { vendorId: Number(vendorId), tenantId },
      include: {
        lead: true,
      },
    });

    return opportunities;
  } catch (err) {
    throw new Error(`Erro ao buscar oportunidades do vendedor: ${err.message}`);
  }
};

// ✅ Buscar oportunidades por lead
exports.getOpportunitiesByLead = async (leadId, tenantId) => {
  try {
    const opportunities = await prisma.opportunity.findMany({
      where: { leadId: Number(leadId), tenantId },
      include: {
        vendor: true,
      },
    });

    return opportunities;
  } catch (err) {
    throw new Error(`Erro ao buscar oportunidades do lead: ${err.message}`);
  }
};

exports.createOrderFromOpportunity = createOrderFromOpportunity;
