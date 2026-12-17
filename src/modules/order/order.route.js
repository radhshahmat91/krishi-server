const express = require('express');
const controller = require('./order.controller');
const { verifyToken, verifyUser } = require('../../middlewares/auth');

const router = express.Router();
router.post('/', verifyToken, verifyUser, controller.create);
router.get('/my', verifyToken, verifyUser, controller.my);
router.get('/my/:tranId', verifyToken, verifyUser, controller.byTranId);
module.exports = router;
