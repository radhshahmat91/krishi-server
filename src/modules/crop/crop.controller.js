const catchAsync = require('../../utils/catchAsync');
const service = require('./crop.service');

exports.list = catchAsync(async (req, res) => {
  const crops = await service.listCrops(req.query);
  res.json({ success: true, data: crops });
});
exports.create = catchAsync(async (req, res) => {
  const crop = await service.createCrop(req.body);
  res.status(201).json({ success: true, message: 'Crop created.', data: crop });
});
exports.update = catchAsync(async (req, res) => {
  const crop = await service.updateCrop(req.params.id, req.body);
  res.json({ success: true, message: 'Crop updated.', data: crop });
});
exports.remove = catchAsync(async (req, res) => {
  await service.deleteCrop(req.params.id);
  res.json({ success: true, message: 'Crop deleted.' });
});
