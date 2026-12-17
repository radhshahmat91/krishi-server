const express = require('express');
const controller = require('./crop.controller');
const { verifyToken, verifyAdmin } = require('../../middlewares/auth');

const router = express.Router();
router.get('/', controller.list);
router.post('/', verifyToken, verifyAdmin, controller.create);
router.patch('/:id', verifyToken, verifyAdmin, controller.update);
router.delete('/:id', verifyToken, verifyAdmin, controller.remove);
module.exports = router;
