const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../modules/auth/middleware/middleware');
const controller = require('../modules/expenses/controller');

router.get('/getAllExpenses', authenticate, controller.getAllExpenses);
router.get('/expensesSummary', authenticate, controller.getExpensesSummary);
router.get('/categories', authenticate, controller.getCategories);
router.get('/:id', authenticate, controller.getExpense);
router.get('/order/:id', authenticate, controller.getExpensesByOrder);
router.post('/createExpense', authenticate, controller.createExpense);
router.put('/updateExpense/:id', authenticate, controller.updateExpense);
router.put('/approveExpense/:id', authenticate, authorize(['ADMIN','TENANT_ADMIN']), controller.approveExpense);
router.put('/disapproveExpense/:id', authenticate, authorize(['ADMIN','TENANT_ADMIN']), controller.disapproveExpense);

router.delete('/deleteExpense/:id', authenticate, controller.deleteExpense);

module.exports = router;
