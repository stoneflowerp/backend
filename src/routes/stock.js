const express = require('express');
const router = express.Router();
const stockController = require('../modules/inventory/controller');

// ITEMS
router.get('/getAllItems', stockController.getAllItems);
router.get('/getItemById/:id', stockController.getItemById);
router.post('/createItem', stockController.createItem);
router.put('/updateItem/:id', stockController.updateItem);
router.delete('/deleteItem/:id', stockController.deleteItem);    

// LOCATIONS
router.get('/GetAlllocations', stockController.getAllLocations);
router.get('/GetLocationById/:id', stockController.getLocationById);
router.post('/createLocation', stockController.createLocation);
router.put('/updateLocation/:id', stockController.updateLocation);
router.delete('/deleteLocation/:id', stockController.deleteLocation);

// STOCK MOVEMENTS
router.get('/getAllMovements', stockController.getAllMovements);
router.get('/getMovementById/:id', stockController.getMovementById);
router.post('/createMovement', stockController.createMovement);

// RESERVATIONS
router.get('/getAllReservations', stockController.getAllReservations);
router.post('/createReservation', stockController.createReservation);
router.put('/updateReservationStatus/:id', stockController.updateReservationStatus);

// ALERTS
router.get('/alerts/low', stockController.getLowStockAlerts);
// Example placeholder for future AI suggestion endpoint:
// router.get('/alerts/suggestions', stockController.getAISuggestions);


module.exports = router;
