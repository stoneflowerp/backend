const express = require('express');
const router = express.Router();
const stockController = require('../modules/inventory/controller');
const { authenticate, authorize } = require('../modules/auth/middleware/middleware');

// ITEMS
router.get('/getAllItems', authenticate, stockController.getAllItems);
router.get('/getItemById/:id', authenticate, stockController.getItemById);
router.post('/createItem', authenticate, stockController.createItem);
router.put('/updateItem/:id', authenticate, stockController.updateItem);
router.delete('/deleteItem/:id', authenticate, stockController.deleteItem);    

// LOCATIONS
router.get('/GetAlllocations', authenticate, stockController.getAllLocations);
router.get('/GetLocationById/:id', authenticate, stockController.getLocationById);
router.post('/createLocation', authenticate, stockController.createLocation);
router.put('/updateLocation/:id', authenticate, stockController.updateLocation);
router.delete('/deleteLocation/:id', authenticate, stockController.deleteLocation);

// STOCK MOVEMENTS
router.get('/getAllMovements', authenticate, stockController.getAllMovements);
router.get('/getMovementById/:id', authenticate, stockController.getMovementById);
router.post('/createMovement', authenticate, stockController.createMovement);

// RESERVATIONS
router.get('/getAllReservations', authenticate, stockController.getAllReservations);
router.post('/createReservation', authenticate, stockController.createReservation);
router.put('/updateReservationStatus/:id', authenticate, stockController.updateReservationStatus);

// ALERTS
router.get('/alerts/low', authenticate, stockController.getLowStockAlerts);
// Example placeholder for future AI suggestion endpoint:
// router.get('/alerts/suggestions', stockController.getAISuggestions);


module.exports = router;
