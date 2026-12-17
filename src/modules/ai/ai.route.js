const express = require('express');
const controller = require('./ai.controller');
const { verifyToken, verifyUser, verifyOperator } = require('../../middlewares/auth');

const router = express.Router();
router.post('/assistant', verifyToken, verifyUser, controller.assistant);
router.post('/describe', verifyToken, verifyOperator, controller.describe);
router.post('/price-suggestion', verifyToken, verifyOperator, controller.priceSuggestion);
module.exports = router;
