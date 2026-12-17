const express = require('express');
const controller = require('./user.controller');
const { verifyToken, verifyUser } = require('../../middlewares/auth');

const router = express.Router();
router.get('/me', verifyToken, controller.me);
router.patch('/profile', verifyToken, controller.updateProfile);
router.get('/user/stats', verifyToken, verifyUser, controller.userStats);
module.exports = router;
