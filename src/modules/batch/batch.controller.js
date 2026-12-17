const catchAsync = require('../../utils/catchAsync');
const service = require('./batch.service');

exports.list = catchAsync(async (req, res) => {
  const result = await service.listBatches(req.query);
  res.json({ success: true, ...result });
});
exports.latest = catchAsync(async (req, res) => {
  res.json({ success: true, data: await service.latestBatches() });
});
exports.getOne = catchAsync(async (req, res) => {
  res.json({ success: true, data: await service.getBatch(req.params.id) });
});
exports.create = catchAsync(async (req, res) => {
  const batch = await service.createBatch(req.dbUser, req.body);
  res.status(201).json({ success: true, message: 'Harvest batch created.', data: batch });
});
exports.update = catchAsync(async (req, res) => {
  const batch = await service.updateBatch(req.dbUser, req.params.id, req.body);
  res.json({ success: true, message: 'Batch updated.', data: batch });
});
exports.remove = catchAsync(async (req, res) => {
  await service.deleteBatch(req.dbUser, req.params.id);
  res.json({ success: true, message: 'Batch deleted.' });
});
exports.updateStatus = catchAsync(async (req, res) => {
  const batch = await service.updateBatchStatus(req.dbUser, req.params.id, req.body?.status);
  res.json({ success: true, message: `Batch marked as ${batch.status}.`, data: batch });
});
exports.my = catchAsync(async (req, res) => {
  res.json({ success: true, data: await service.myBatches(req.user.email) });
});
exports.orders = catchAsync(async (req, res) => {
  const result = await service.batchOrders(req.dbUser, req.params.id);
  res.json({ success: true, data: result });
});
