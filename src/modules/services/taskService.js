// backend/src/modules/services/taskService.js

import { prisma } from '../../utils/prisma.js';

// ✅ Tasks por usuário
export async function getTasksByUser(userId, tenantId) {
  return await prisma.task.findMany({
    where: {
      tenantId,
      vendorId: userId,
    },
    include: {
      lead: {
        select: {
          id: true,
          company: true,
          email: true,
          phone: true,
          score: true,
          scoreBand: true,
        },
      },
      vendor: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });
}

// ✅ Todas as tasks do tenant
export async function getAllTasks(tenantId) {
  return await prisma.task.findMany({
    where: { tenantId },
    include: {
      lead: {
        select: {
          id: true,
          company: true,
          email: true,
          phone: true,
          score: true,
          scoreBand: true,
        },
      },
      vendor: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
    orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }],
  });
}

export async function getTaskById(taskId, tenantId) {
  if (!taskId || isNaN(taskId)) {
    throw new Error('ID inválido');
  }

  return await prisma.task.findFirst({
    where: { id: Number(taskId), tenantId },
    include: {
      lead: {
        select: {
          id: true,
          company: true,
          email: true,
          phone: true,
          score: true,
          scoreBand: true,
        },
      },
      vendor: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  });
}

export async function createTask(data) {
  return await prisma.task.create({
    data,
    include: {
      lead: true,
      vendor: true,
    },
  });
}

export async function updateTask(taskId, data, tenantId) {
  // garante que pertence ao tenant
  const existing = await prisma.task.findFirst({
    where: { id: Number(taskId), tenantId },
  });
  if (!existing) {
    throw new Error('Task não encontrada para este tenant');
  }

  return await prisma.task.update({
    where: { id: Number(taskId) },
    data,
    include: {
      lead: true,
      vendor: true,
    },
  });
}

export async function completeTask(taskId, tenantId) {
  const existing = await prisma.task.findFirst({
    where: { id: Number(taskId), tenantId },
  });
  if (!existing) {
    throw new Error('Task não encontrada para este tenant');
  }

  return await prisma.task.update({
    where: { id: Number(taskId) },
    data: {
      status: 'DONE',
      completedAt: new Date(),
    },
    include: {
      lead: true,
      vendor: true,
    },
  });
}

export async function deleteTask(taskId, tenantId) {
  const existing = await prisma.task.findFirst({
    where: { id: Number(taskId), tenantId },
  });
  if (!existing) {
    throw new Error('Task não encontrada para este tenant');
  }

  return await prisma.task.delete({
    where: { id: Number(taskId) },
  });
}

export async function getPendingTasks(userId, tenantId) {
  return await prisma.task.findMany({
    where: {
      tenantId,
      status: 'TODO',
      ...(userId && { vendorId: userId }),
    },
    include: {
      lead: true,
      vendor: true,
    },
    orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }],
  });
}

export async function getHighPriorityTasks(userId, tenantId) {
  return await prisma.task.findMany({
    where: {
      tenantId,
      status: 'TODO',
      priority: 'ALTA',
      ...(userId && { vendorId: userId }),
    },
    include: {
      lead: true,
      vendor: true,
    },
    orderBy: { createdAt: 'desc' },
  });
}
