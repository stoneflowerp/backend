const express = require('express');
const router = express.Router();
const ctrl = require('../modules/users/controller');
const { authenticate, authorize } = require('../modules/auth/middleware/middleware');

router.post('/createUser', authenticate, authorize(['ADMIN']), ctrl.createUser);
router.get('/getAllUsers', authenticate, authorize(['ADMIN']), ctrl.getAllUsers);
router.get('/getUserByid/:id', authenticate, ctrl.getUserById);
router.get('/technicians', authenticate, ctrl.getTechnicians);
router.put('/updateUser/:id', authenticate, authorize(['ADMIN']), ctrl.updateUser);
router.delete('/deletUser/:id', authenticate, authorize(['ADMIN']), ctrl.deleteUser);

module.exports = router;
