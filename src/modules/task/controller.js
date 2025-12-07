// backend/src/modules/controllers/taskController.js

import * as taskService from '../services/taskService.js';

// ✅ GET /tasks - Todas as tasks
export async function getTasks(req, res) {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res
        .status(400)
        .json({ success: false, error: 'TenantId não encontrado' });
    }

    const { userId } = req.query;

    const tasks = userId
      ? await taskService.getTasksByUser(Number(userId), tenantId)
      : await taskService.getAllTasks(tenantId);

    res.json({
      success: true,
      data: tasks,
      total: tasks.length,
    });
  } catch (error) {
    console.log(error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
}

// ✅ GET /tasks/pending - Tasks pendentes
export async function getPendingTasks(req, res) {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res
        .status(400)
        .json({ success: false, error: 'TenantId não encontrado' });
    }

    const { userId } = req.query;

    const tasks = await taskService.getPendingTasks(
      userId ? Number(userId) : undefined,
      tenantId
    );

    res.json({
      success: true,
      data: tasks,
      total: tasks.length,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
}

// ✅ GET /tasks/high-priority - Tasks urgentes
export async function getHighPriorityTasks(req, res) {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res
        .status(400)
        .json({ success: false, error: 'TenantId não encontrado' });
    }

    const { userId } = req.query;

    const tasks = await taskService.getHighPriorityTasks(
      userId ? Number(userId) : undefined,
      tenantId
    );

    res.json({
      success: true,
      data: tasks,
      total: tasks.length,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
}

// ✅ GET /tasks/:id - Detalhes de uma task
export async function getTaskById(req, res) {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res
        .status(400)
        .json({ success: false, error: 'TenantId não encontrado' });
    }

    const { id } = req.params;

    const task = await taskService.getTaskById(Number(id), tenantId);

    if (!task) {
      return res.status(404).json({
        success: false,
        error: 'Task não encontrada',
      });
    }

    res.json({
      success: true,
      data: task,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
}

// ✅ POST /tasks - Criar task
export async function createTask(req, res) {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res
        .status(400)
        .json({ success: false, error: 'TenantId não encontrado' });
    }

    const { vendorId, leadId, type, priority, title, description, autoCreated } =
      req.body;

    if (!vendorId || !leadId || !type || !title) {
      return res.status(400).json({
        success: false,
        error: 'vendorId, leadId, type e title são obrigatórios',
      });
    }

    const task = await taskService.createTask({
      tenantId, // 🔑
      vendorId,
      leadId,
      type,
      priority: priority || 'MEDIA',
      title,
      description,
      autoCreated: autoCreated || false,
    });

    res.status(201).json({
      success: true,
      data: task,
      message: 'Task criada com sucesso',
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
}

// ✅ PUT /tasks/:id - Atualizar task
export async function updateTask(req, res) {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res
        .status(400)
        .json({ success: false, error: 'TenantId não encontrado' });
    }

    const { id } = req.params;
    const { status, priority, description } = req.body;

    const task = await taskService.updateTask(
      Number(id),
      {
        status,
        priority,
        description,
      },
      tenantId
    );

    res.json({
      success: true,
      data: task,
      message: 'Task atualizada com sucesso',
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
}

// ✅ PATCH /tasks/:id/complete - Marcar como concluída
export async function completeTask(req, res) {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res
        .status(400)
        .json({ success: false, error: 'TenantId não encontrado' });
    }

    const { id } = req.params;

    const task = await taskService.completeTask(Number(id), tenantId);

    res.json({
      success: true,
      data: task,
      message: 'Task concluída com sucesso',
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
}

// ✅ DELETE /tasks/:id - Deletar task
export async function deleteTask(req, res) {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) {
      return res
        .status(400)
        .json({ success: false, error: 'TenantId não encontrado' });
    }

    const { id } = req.params;

    await taskService.deleteTask(Number(id), tenantId);

    res.json({
      success: true,
      message: 'Task deletada com sucesso',
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
}
