const catchAsync = require('../../utils/catchAsync');
const service = require('./ai.service');

exports.assistant = catchAsync(async (req, res) => {
  const answer = await service.harvestAssistant(req.body?.question || req.body?.message);
  res.json({ success: true, data: { answer } });
});
exports.describe = catchAsync(async (req, res) => {
  const description = await service.describeBatch(req.body || {});
  res.json({ success: true, data: { description } });
});
exports.priceSuggestion = catchAsync(async (req, res) => {
  const suggestion = await service.suggestPrice(req.body || {});
  res.json({ success: true, data: { suggestion } });
});
