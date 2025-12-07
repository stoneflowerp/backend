const express = require('express');
const router = express.Router();
const taskController = require('../modules/task/controller.js');
const { authenticate } = require('../modules/auth/middleware/middleware');

// ← Adicione autenticação conforme sua setup
// router.use(authenticateToken);

// GET
router.get('/getAllTasks', authenticate, taskController.getTasks);
router.get('/pending', authenticate, taskController.getPendingTasks);
router.get('/high-priority', authenticate, taskController.getHighPriorityTasks);
router.get('/:id', authenticate, taskController.getTaskById);

// POST
router.post('/', authenticate, taskController.createTask);

// PUT
router.put('/:id', authenticate, taskController.updateTask);

// PATCH
router.patch('/:id/complete', authenticate, taskController.completeTask);

// DELETE
router.delete('/:id', authenticate, taskController.deleteTask);

module.exports = router;
