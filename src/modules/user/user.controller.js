const catchAsync = require('../../utils/catchAsync');
const service = require('./user.service');
const orderService = require('../order/order.service');

exports.me = catchAsync(async (req, res) => {
  res.json({ success: true, data: req.dbUser });
});
exports.updateProfile = catchAsync(async (req, res) => {
  const user = await service.updateProfile(req.user.email, req.body);
  res.json({ success: true, message: 'Profile updated.', data: user });
});
exports.userStats = catchAsync(async (req, res) => {
  res.json({ success: true, data: await orderService.userStats(req.user.email) });
});
