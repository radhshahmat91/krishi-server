const express = require('express');
const controller = require('./batch.controller');
const { verifyToken, verifyOperator, verifyVerifiedOperator } = require('../../middlewares/auth');

const router = express.Router();
// Public
router.get('/', controller.list);
router.get('/latest', controller.latest);
// Operator (must be declared before /:id)
router.get('/my', verifyToken, verifyOperator, controller.my);
router.post('/', verifyToken, verifyVerifiedOperator, controller.create);
router.patch('/:id', verifyToken, verifyVerifiedOperator, controller.update);
router.delete('/:id', verifyToken, verifyVerifiedOperator, controller.remove);
router.patch('/:id/status', verifyToken, verifyVerifiedOperator, controller.updateStatus);
router.get('/:id/orders', verifyToken, verifyOperator, controller.orders);
// Public details
router.get('/:id', controller.getOne);
module.exports = router;
