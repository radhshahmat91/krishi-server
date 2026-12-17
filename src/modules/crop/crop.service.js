const Crop = require('./crop.model');
const Batch = require('../batch/batch.model');
const AppError = require('../../utils/AppError');

async function listCrops(query = {}) {
  const filter = {};
  if (query.active === 'true') filter.isActive = true;
  if (query.category) filter.category = query.category;
  return Crop.find(filter).sort({ createdAt: -1 }).lean();
}

async function createCrop(body) {
  const { name, category, image, season, description } = body || {};
  if (!name || !category) throw new AppError(400, 'Crop name and category are required.');
  return Crop.create({ name: name.trim(), category, image: image || '', season: season || '', description: description || '' });
}

async function updateCrop(id, body) {
  const allowed = ['name', 'category', 'image', 'season', 'description', 'isActive'];
  const update = {};
  allowed.forEach((key) => { if (body && body[key] !== undefined) update[key] = body[key]; });
  const crop = await Crop.findByIdAndUpdate(id, update, { returnDocument: 'after', runValidators: true });
  if (!crop) throw new AppError(404, 'Crop not found.');
  return crop;
}

async function deleteCrop(id) {
  const crop = await Crop.findById(id);
  if (!crop) throw new AppError(404, 'Crop not found.');
  const usedBy = await Batch.countDocuments({ cropId: crop._id });
  if (usedBy > 0) {
    throw new AppError(409, 'This crop is used by harvest batches and cannot be deleted. Make it inactive instead.');
  }
  await crop.deleteOne();
  return crop;
}

module.exports = { listCrops, createCrop, updateCrop, deleteCrop };
