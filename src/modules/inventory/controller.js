// controllers/estoque.controller.js

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// ============== ITEMS ==============

/**
 * GET /estoque/items
 * Retorna todos os itens de estoque com busca opcional
 */
export const getAllItems = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { search } = req.query;
    
    console.log('🔍 USUÁRIO DECIFRADO:', req.user);
    console.log('🔍 TENANT ID:', tenantId);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const where = {
      tenantId,
      ...(search && {
        OR: [
          { nome: { contains: search, mode: 'insensitive' } },
          { sku: { contains: search, mode: 'insensitive' } },
          { categoria: { contains: search, mode: 'insensitive' } }
        ]
      })
    };

    const items = await prisma.itemEstoque.findMany({
      where,
      include: { localizacaoAtual: true },
      orderBy: { nome: 'asc' }
    });

    res.json(items);
  } catch (err) {
    console.error('❌ Erro getAllItems:', err);
    res.status(500).json({ error: 'Erro ao listar itens', details: err.message });
  }
};

/**
 * GET /estoque/items/:id
 * Retorna um item específico
 */
export const getItemById = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const itemId = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const item = await prisma.itemEstoque.findFirst({
      where: { id: itemId, tenantId }, // ✅ Garantir isolamento por tenant
      include: {
        localizacaoAtual: true,
        movimentacoes: { 
          orderBy: { dataHora: 'desc' }, 
          take: 10 
        }
      }
    });

    if (!item) {
      return res.status(404).json({ error: 'Item não encontrado' });
    }

    res.json(item);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao buscar item' });
  }
};

/**
 * POST /estoque/items
 * Cria um novo item de estoque
 */
export const createItem = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Validar se SKU é único por tenant
    const existingSku = await prisma.itemEstoque.findFirst({
      where: {
        tenantId,
        sku: req.body.sku
      }
    });

    if (existingSku) {
      return res.status(400).json({ error: 'SKU já existe para este tenant' });
    }

    const item = await prisma.itemEstoque.create({
      data: {
        ...req.body,
        tenantId // ✅ Adicionar tenantId ao item
      },
      include: { localizacaoAtual: true }
    });

    res.status(201).json(item);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
};

/**
 * PUT /estoque/items/:id
 * Atualiza um item
 */
export const updateItem = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const itemId = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se item pertence ao tenant
    const existingItem = await prisma.itemEstoque.findFirst({
      where: { id: itemId, tenantId }
    });

    if (!existingItem) {
      return res.status(404).json({ error: 'Item não encontrado' });
    }

    // ✅ Se está alterando SKU, validar unicidade
    if (req.body.sku && req.body.sku !== existingItem.sku) {
      const duplicateSku = await prisma.itemEstoque.findFirst({
        where: {
          tenantId,
          sku: req.body.sku,
          NOT: { id: itemId }
        }
      });

      if (duplicateSku) {
        return res.status(400).json({ error: 'SKU já existe para este tenant' });
      }
    }

    // ✅ Remover tenantId do body para não alterar
    delete req.body.tenantId;

    const item = await prisma.itemEstoque.update({
      where: { id: itemId },
      data: req.body,
      include: { localizacaoAtual: true }
    });

    res.json(item);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
};

/**
 * DELETE /estoque/items/:id
 * Deleta um item
 */
export const deleteItem = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const itemId = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se item pertence ao tenant
    const item = await prisma.itemEstoque.findFirst({
      where: { id: itemId, tenantId }
    });

    if (!item) {
      return res.status(404).json({ error: 'Item não encontrado' });
    }

    await prisma.itemEstoque.delete({
      where: { id: itemId }
    });

    res.json({ deleted: true, id: item.id });
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
};

// ============== LOCATIONS ==============

/**
 * GET /estoque/locations
 * Retorna todas as localizações
 */
export const getAllLocations = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const locations = await prisma.localizacao.findMany({
      where: { tenantId }, // ✅ Filtrar por tenant
      include: { itens: true },
      orderBy: { nome: 'asc' }
    });

    res.json(locations);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao listar localizações' });
  }
};

/**
 * GET /estoque/locations/:id
 * Retorna uma localização específica
 */
export const getLocationById = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const locationId = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const location = await prisma.localizacao.findFirst({
      where: { id: locationId, tenantId }, // ✅ Garantir isolamento por tenant
      include: { itens: true }
    });

    if (!location) {
      return res.status(404).json({ error: 'Localização não encontrada' });
    }

    res.json(location);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao buscar localização' });
  }
};

/**
 * POST /estoque/locations
 * Cria uma nova localização
 */
export const createLocation = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const location = await prisma.localizacao.create({
      data: {
        ...req.body,
        tenantId // ✅ Adicionar tenantId
      },
      include: { itens: true }
    });

    res.status(201).json(location);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
};

/**
 * PUT /estoque/locations/:id
 * Atualiza uma localização
 */
export const updateLocation = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const locationId = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se localização pertence ao tenant
    const existingLocation = await prisma.localizacao.findFirst({
      where: { id: locationId, tenantId }
    });

    if (!existingLocation) {
      return res.status(404).json({ error: 'Localização não encontrada' });
    }

    delete req.body.tenantId;

    const location = await prisma.localizacao.update({
      where: { id: locationId },
      data: req.body,
      include: { itens: true }
    });

    res.json(location);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
};

/**
 * DELETE /estoque/locations/:id
 * Deleta uma localização
 */
export const deleteLocation = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const locationId = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Verificar se localização pertence ao tenant
    const location = await prisma.localizacao.findFirst({
      where: { id: locationId, tenantId }
    });

    if (!location) {
      return res.status(404).json({ error: 'Localização não encontrada' });
    }

    await prisma.localizacao.delete({
      where: { id: locationId }
    });

    res.json({ deleted: true, id: location.id });
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
};

// ============== MOVEMENTS ==============

/**
 * GET /estoque/movements
 * Retorna movimentações com filtros
 */
export const getAllMovements = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { itemId, osId, tipo, localId } = req.query;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const where = {
      item: { tenantId }, // ✅ Filtrar por tenant via item
      ...(itemId && { itemId: Number(itemId) }),
      ...(osId && { osId: Number(osId) }),
      ...(tipo && { tipo }),
      ...(localId && {
        OR: [
          { localOrigemId: Number(localId) },
          { localDestinoId: Number(localId) }
        ]
      })
    };

    const movimentacoes = await prisma.movimentacaoEstoque.findMany({
      where,
      orderBy: { dataHora: 'desc' },
      include: { 
        item: true, 
        usuario: true, 
        os: true 
      }
    });

    res.json(movimentacoes);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao listar movimentações' });
  }
};

/**
 * GET /estoque/movements/:id
 * Retorna uma movimentação específica
 */
export const getMovementById = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const movementId = Number(req.params.id);

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const movimento = await prisma.movimentacaoEstoque.findFirst({
      where: {
        id: movementId,
        item: { tenantId } // ✅ Garantir isolamento por tenant
      },
      include: { 
        item: true, 
        usuario: true, 
        os: true 
      }
    });

    if (!movimento) {
      return res.status(404).json({ error: 'Movimentação não encontrada' });
    }

    res.json(movimento);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao buscar movimentação' });
  }
};

/**
 * POST /estoque/movements
 * Cria uma movimentação de estoque
 */
export const createMovement = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { usuarioId, itemId, quantidade, localOrigemId, localDestinoId, osId } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // Validações básicas
    if (!itemId || !quantidade) {
      return res.status(400).json({ error: 'Item e quantidade são obrigatórios' });
    }

    if (localOrigemId === localDestinoId) {
      return res.status(400).json({ error: 'Destino não pode ser igual a origem' });
    }

    // ✅ Verificar se item pertence ao tenant
    const item = await prisma.itemEstoque.findFirst({
      where: { id: Number(itemId), tenantId }
    });

    if (!item || item.ativo === false) {
      return res.status(400).json({ error: 'Item inativo ou não existe' });
    }

    // ✅ Verificar disponibilidade de estoque
    const disponivel = await getAvailableStock(Number(itemId), tenantId);

    if (quantidade > disponivel) {
      return res.status(400).json({
        error: `Estoque insuficiente, disponível: ${disponivel}`
      });
    }

    // Validar estoque mínimo
    const saldoAposMovimento = disponivel - quantidade;
    if (saldoAposMovimento < item.estoqueMinimo) {
      return res.status(400).json({
        error: `Movimentação violaria estoque mínimo. Disponível: ${disponivel}, mínimo: ${item.estoqueMinimo}, saldo após: ${saldoAposMovimento}`
      });
    }

    const movement = await prisma.movimentacaoEstoque.create({
      data: {
        itemId: Number(itemId),
        usuarioId: usuarioId ? Number(usuarioId) : null,
        osId: osId ? Number(osId) : null,
        quantidade: Number(quantidade),
        localOrigemId: localOrigemId ? Number(localOrigemId) : null,
        localDestinoId: localDestinoId ? Number(localDestinoId) : null,
        tipo: req.body.tipo || 'TRANSFERENCIA',
        observacoes: req.body.observacoes || null,
        dataHora: new Date()
      },
      include: { 
        item: true, 
        usuario: true, 
        os: true 
      }
    });

    res.status(201).json(movement);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
};

// ============== HELPER ==============

/**
 * Helper: Obter estoque disponível
 */
export async function getAvailableStock(itemId, tenantId) {
  try {
    const item = await prisma.itemEstoque.findFirst({
      where: { id: itemId, tenantId }
    });

    if (!item) return 0;

    const reservas = await prisma.reservaEstoque.findMany({
      where: {
        itemId,
        status: { in: ['PENDING', 'EFFECTIVE'] }
      }
    });

    const reservadas = reservas.reduce((s, r) => s + r.quantidade, 0);
    return item.quantidade - reservadas;
  } catch (err) {
    console.error('Erro ao calcular estoque:', err);
    return 0;
  }
}

// ============== RESERVATIONS ==============

/**
 * GET /estoque/reservations
 * Retorna todas as reservas
 */
export const getAllReservations = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    const reservas = await prisma.reservaEstoque.findMany({
      where: {
        item: { tenantId } // ✅ Filtrar por tenant
      },
      include: { 
        item: true, 
        usuario: true, 
        os: true 
      },
      orderBy: { criadoEm: 'desc' }
    });

    res.json(reservas);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao listar reservas' });
  }
};

/**
 * POST /estoque/reservations
 * Cria uma reserva de estoque
 */
export const createReservation = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const { itemId, osId, usuarioId, quantidade } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!itemId || !quantidade) {
      return res.status(400).json({ error: 'Item e quantidade são obrigatórios' });
    }

    // ✅ Verificar se item pertence ao tenant
    const item = await prisma.itemEstoque.findFirst({
      where: { id: Number(itemId), tenantId }
    });

    if (!item || item.ativo === false) {
      return res.status(400).json({ error: 'Item inativo ou não existe' });
    }

    // ✅ Verificar se já existe reserva
    const reservaExistente = await prisma.reservaEstoque.findFirst({
      where: {
        itemId: Number(itemId),
        ...(osId && { osId: Number(osId) }),
        ...(usuarioId && { usuarioId: Number(usuarioId) }),
        status: { in: ['PENDING', 'EFFECTIVE'] }
      }
    });

    if (reservaExistente) {
      return res.status(400).json({
        error: 'Já existe uma reserva ativa para este item, OS e técnico'
      });
    }

    // ✅ Verificar disponibilidade
    const disponivel = await getAvailableStock(Number(itemId), tenantId);

    if (Number(quantidade) > disponivel) {
      return res.status(400).json({
        error: `Estoque insuficiente, disponível: ${disponivel}`
      });
    }

    const reserva = await prisma.reservaEstoque.create({
      data: {
        itemId: Number(itemId),
        osId: osId ? Number(osId) : null,
        usuarioId: usuarioId ? Number(usuarioId) : null,
        quantidade: Number(quantidade),
        status: req.body.status || 'PENDING',
        observacoes: req.body.observacoes || null
      },
      include: { 
        item: true, 
        usuario: true, 
        os: true 
      }
    });

    res.status(201).json(reserva);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
};

/**
 * PUT /estoque/reservations/:id/status
 * Atualiza status de uma reserva
 */
export const updateReservationStatus = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;
    const reservaId = Number(req.params.id);
    const { status } = req.body;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    if (!status) {
      return res.status(400).json({ error: 'Status é obrigatório' });
    }

    // ✅ Verificar se reserva pertence ao tenant
    const reserva = await prisma.reservaEstoque.findFirst({
      where: {
        id: reservaId,
        item: { tenantId }
      }
    });

    if (!reserva) {
      return res.status(404).json({ error: 'Reserva não encontrada' });
    }

    const updatedReserva = await prisma.reservaEstoque.update({
      where: { id: reservaId },
      data: { status },
      include: { 
        item: true, 
        usuario: true, 
        os: true 
      }
    });

    res.json(updatedReserva);
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: err.message });
  }
};

// ============== ALERTS ==============

/**
 * GET /estoque/alerts/low-stock
 * Retorna itens com estoque baixo
 */
export const getLowStockAlerts = async (req, res) => {
  try {
    const tenantId = req.user?.tenantId;

    if (!tenantId) {
      return res.status(400).json({ error: 'TenantId não encontrado' });
    }

    // ✅ Buscar itens com estoque abaixo do mínimo
    const items = await prisma.itemEstoque.findMany({
      where: {
        tenantId,
        ativo: true,
        quantidade: {
          lt: prisma.raw(`"estoqueMinimo"`)
        }
      },
      include: { localizacaoAtual: true },
      orderBy: { quantidade: 'asc' }
    });

    res.json(items);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao buscar alertas de estoque baixo' });
  }
};
