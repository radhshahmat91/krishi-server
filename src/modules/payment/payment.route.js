const express = require('express');
const controller = require('./payment.controller');
const { verifyToken, verifyUser } = require('../../middlewares/auth');

const router = express.Router();
// SSLCommerz callbacks (public, server-to-server / browser redirect posts)
router.post('/success', controller.success);
router.post('/fail', controller.fail);
router.post('/cancel', controller.cancel);
router.post('/ipn', controller.ipn);
// Buyer payment history
router.get('/my', verifyToken, verifyUser, controller.my);
module.exports = router;
