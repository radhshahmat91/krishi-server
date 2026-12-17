const catchAsync = require('../../utils/catchAsync');
const service = require('./order.service');

exports.create = catchAsync(async (req, res) => {
  const { order, gatewayUrl } = await service.createOrder(req.dbUser, req.body);
  res.status(201).json({ success: true, message: 'Order created. Redirecting to payment.', data: order, gatewayUrl });
});
exports.my = catchAsync(async (req, res) => {
  res.json({ success: true, data: await service.myOrders(req.user.email, req.query) });
});
exports.byTranId = catchAsync(async (req, res) => {
  res.json({ success: true, data: await service.getMyOrderByTranId(req.user.email, req.params.tranId) });
});
exports.stats = catchAsync(async (req, res) => {
  res.json({ success: true, data: await service.userStats(req.user.email) });
});
