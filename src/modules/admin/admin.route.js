const express = require('express');
const controller = require('./admin.controller');
const { verifyToken, verifyAdmin, verifyOperator } = require('../../middlewares/auth');

const router = express.Router();
// Operator overview stats: GET /api/operator/stats (mounted under /api)
router.get('/operator/stats', verifyToken, verifyOperator, controller.operatorStats);
// Admin
router.get('/admin/stats', verifyToken, verifyAdmin, controller.adminStats);
router.get('/admin/users', verifyToken, verifyAdmin, controller.users);
router.patch('/admin/users/:id/verify', verifyToken, verifyAdmin, controller.verifyUser);
router.get('/admin/batches', verifyToken, verifyAdmin, controller.batches);
router.get('/admin/payments', verifyToken, verifyAdmin, controller.transactions);
router.get('/admin/transactions', verifyToken, verifyAdmin, controller.transactions);
module.exports = router;
