const express = require('express');
const router = express.Router();
const { authenticate } = require('../modules/auth/middleware/middleware');
const controller = require('../modules/expenses/controller');

router.get('/getAllExpenses', authenticate, controller.getAllExpenses);
router.get('/expensesSummary', authenticate, controller.getExpensesSummary);
router.get('/categories', authenticate, controller.getCategories);
router.get('/:id', authenticate, controller.getExpense);
router.get('/order/:id', authenticate, controller.getExpensesByOrder);
router.post('/createExpense', authenticate, controller.createExpense);
router.put('/updateExpense/:id', authenticate, controller.updateExpense);
router.put('/approveExpense/:id', authenticate, controller.approveExpense);
router.put('/disapproveExpense/:id', authenticate, controller.disapproveExpense);

router.delete('/deleteExpense/:id', controller.deleteExpense);

module.exports = router;
