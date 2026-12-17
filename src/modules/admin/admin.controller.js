const catchAsync = require('../../utils/catchAsync');
const service = require('./admin.service');

exports.operatorStats = catchAsync(async (req, res) => {
  res.json({ success: true, data: await service.operatorStats(req.user.email) });
});
exports.adminStats = catchAsync(async (req, res) => {
  res.json({ success: true, data: await service.adminStats() });
});
exports.users = catchAsync(async (req, res) => {
  res.json({ success: true, data: await service.listUsers(req.query) });
});
exports.verifyUser = catchAsync(async (req, res) => {
  const user = await service.setOperatorVerification(req.params.id, req.body?.isVerified);
  res.json({
    success: true,
    message: user.isVerified ? 'Operator verified.' : 'Operator unverified.',
    data: user,
  });
});
exports.batches = catchAsync(async (req, res) => {
  res.json({ success: true, data: await service.listAllBatches(req.query) });
});
exports.transactions = catchAsync(async (req, res) => {
  const result = await service.allTransactions(req.query);
  res.json({ success: true, data: result.transactions, totalValidRevenue: result.totalValidRevenue, validCount: result.validCount });
});
