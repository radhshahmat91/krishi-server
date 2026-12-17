const Batch = require('./batch.model');
const Crop = require('../crop/crop.model');
const Order = require('../order/order.model');
const AppError = require('../../utils/AppError');

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function validateBatchNumbers({ totalKg, pricePerKg, minOrderKg, deliveryCharge }) {
  const nums = { totalKg, pricePerKg, minOrderKg, deliveryCharge };
  for (const [key, value] of Object.entries(nums)) {
    if (value === undefined || value === '' || Number.isNaN(Number(value))) {
      throw new AppError(400, `${key} must be a number.`);
    }
  }
  if (Number(totalKg) <= 0) throw new AppError(400, 'Total kg must be positive.');
  if (Number(pricePerKg) <= 0) throw new AppError(400, 'Price per kg must be positive.');
  if (Number(minOrderKg) <= 0) throw new AppError(400, 'Minimum order must be positive.');
  if (Number(deliveryCharge) < 0) throw new AppError(400, 'Delivery charge cannot be negative.');
  if (Number(minOrderKg) > Number(totalKg)) throw new AppError(400, 'Minimum order cannot be more than total kg.');
}

/**
 * Challenge 1 + 3: server-side search, filter, sort and pagination.
 * GET /api/batches?search=mango&category=Fruit&district=Rajshahi&sort=price-asc&page=1&limit=9
 */
async function listBatches(query = {}) {
  const filter = { status: query.status && ['open', 'dispatched', 'delivered'].includes(query.status) ? query.status : 'open' };
  if (query.search) {
    const rx = new RegExp(escapeRegex(query.search.trim()), 'i');
    filter.$or = [{ title: rx }, { cropName: rx }];
  }
  if (query.category) filter.category = query.category;
  if (query.district) filter.district = query.district;
  if (query.availableOnly === 'true') filter.availableKg = { $gt: 0 };

  const sortMap = {
    'price-asc': { pricePerKg: 1 },
    'price-desc': { pricePerKg: -1 },
    'harvest-asc': { harvestDate: 1 },
    newest: { createdAt: -1 },
  };
  const sortBy = sortMap[query.sort] || { createdAt: -1 };
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(query.limit) || 9));

  const [batches, total] = await Promise.all([
    Batch.find(filter).sort(sortBy).skip((page - 1) * limit).limit(limit).lean(),
    Batch.countDocuments(filter),
  ]);
  return { batches, total, page, totalPages: Math.max(1, Math.ceil(total / limit)), limit };
}

async function latestBatches() {
  return Batch.find({ status: 'open', availableKg: { $gt: 0 } }).sort({ createdAt: -1 }).limit(6).lean();
}

async function getBatch(id) {
  const batch = await Batch.findById(id).lean();
  if (!batch) throw new AppError(404, 'Harvest batch not found.');
  return batch;
}

async function createBatch(operator, body) {
  const { cropId, title, description, image, district, harvestDate, totalKg, pricePerKg, minOrderKg, deliveryCharge } = body || {};
  if (!cropId || !title || !district || !harvestDate) {
    throw new AppError(400, 'Crop, title, district and harvest date are required.');
  }
  validateBatchNumbers({ totalKg, pricePerKg, minOrderKg, deliveryCharge });
  const harvest = new Date(harvestDate);
  if (Number.isNaN(harvest.getTime()) || harvest <= new Date()) {
    throw new AppError(400, 'Harvest date must be a future date.');
  }
  const crop = await Crop.findById(cropId);
  if (!crop) throw new AppError(404, 'Crop not found.');
  if (!crop.isActive) throw new AppError(400, 'This crop is inactive and cannot be used for new batches.');

  return Batch.create({
    cropId: crop._id,
    cropName: crop.name,
    category: crop.category,
    title: title.trim(),
    description: description || '',
    image: image || crop.image || '',
    district,
    harvestDate: harvest,
    totalKg: Number(totalKg),
    availableKg: Number(totalKg),
    pricePerKg: Number(pricePerKg),
    minOrderKg: Number(minOrderKg),
    deliveryCharge: Number(deliveryCharge),
    status: 'open',
    operatorName: operator.name,
    operatorEmail: operator.email,
    farmName: operator.farmName || '',
  });
}

async function getOwnBatch(operatorEmail, id) {
  const batch = await Batch.findById(id);
  if (!batch) throw new AppError(404, 'Harvest batch not found.');
  if (batch.operatorEmail !== operatorEmail) throw new AppError(403, 'Forbidden: this batch belongs to another operator.');
  return batch;
}

async function updateBatch(operator, id, body) {
  const batch = await getOwnBatch(operator.email, id);
  if (batch.status !== 'open') throw new AppError(400, 'Only an open batch can be edited.');

  const soldKg = batch.totalKg - batch.availableKg;
  const next = { ...body };
  validateBatchNumbers({
    totalKg: next.totalKg ?? batch.totalKg,
    pricePerKg: next.pricePerKg ?? batch.pricePerKg,
    minOrderKg: next.minOrderKg ?? batch.minOrderKg,
    deliveryCharge: next.deliveryCharge ?? batch.deliveryCharge,
  });
  if (next.totalKg !== undefined && Number(next.totalKg) < soldKg) {
    throw new AppError(400, `Total kg cannot be lower than the ${soldKg} kg already sold.`);
  }
  if (next.harvestDate !== undefined) {
    const harvest = new Date(next.harvestDate);
    if (Number.isNaN(harvest.getTime()) || harvest <= new Date()) throw new AppError(400, 'Harvest date must be a future date.');
    batch.harvestDate = harvest;
  }
  if (next.cropId && String(next.cropId) !== String(batch.cropId)) {
    const crop = await Crop.findById(next.cropId);
    if (!crop) throw new AppError(404, 'Crop not found.');
    if (!crop.isActive) throw new AppError(400, 'This crop is inactive and cannot be used for new batches.');
    batch.cropId = crop._id;
    batch.cropName = crop.name;
    batch.category = crop.category;
  }
  ['title', 'description', 'image', 'district'].forEach((key) => {
    if (next[key] !== undefined) batch[key] = next[key];
  });
  if (next.pricePerKg !== undefined) batch.pricePerKg = Number(next.pricePerKg);
  if (next.minOrderKg !== undefined) batch.minOrderKg = Number(next.minOrderKg);
  if (next.deliveryCharge !== undefined) batch.deliveryCharge = Number(next.deliveryCharge);
  if (next.totalKg !== undefined) {
    batch.totalKg = Number(next.totalKg);
    batch.availableKg = batch.totalKg - soldKg;
  }
  await batch.save();
  return batch;
}

async function deleteBatch(operator, id) {
  const batch = await getOwnBatch(operator.email, id);
  const paidOrders = await Order.countDocuments({
    batchId: batch._id,
    status: { $in: ['confirmed', 'dispatched', 'delivered'] },
  });
  if (paidOrders > 0) throw new AppError(409, 'This batch has confirmed orders and cannot be deleted.');
  await batch.deleteOne();
  return batch;
}

const TRANSITIONS = {
  open: ['dispatched', 'cancelled'],
  dispatched: ['delivered'],
  delivered: [],
  cancelled: [],
};

async function updateBatchStatus(operator, id, nextStatus) {
  const batch = await getOwnBatch(operator.email, id);
  if (!TRANSITIONS[batch.status].includes(nextStatus)) {
    throw new AppError(400, `A ${batch.status} batch cannot be moved to ${nextStatus}.`);
  }
  batch.status = nextStatus;
  await batch.save();

  if (nextStatus === 'dispatched') {
    await Order.updateMany({ batchId: batch._id, status: 'confirmed' }, { status: 'dispatched' });
  } else if (nextStatus === 'delivered') {
    await Order.updateMany({ batchId: batch._id, status: 'dispatched' }, { status: 'delivered' });
  } else if (nextStatus === 'cancelled') {
    await Order.updateMany(
      { batchId: batch._id, status: 'confirmed' },
      { status: 'cancelled', paymentStatus: 'refund_pending' }
    );
  }
  return batch;
}

async function myBatches(operatorEmail) {
  return Batch.find({ operatorEmail }).sort({ createdAt: -1 }).lean();
}

async function batchOrders(operator, id) {
  const batch = await getOwnBatch(operator.email, id);
  const orders = await Order.find({ batchId: batch._id }).sort({ createdAt: -1 }).lean();
  const [summary] = await Order.aggregate([
    { $match: { batchId: batch._id, status: { $in: ['confirmed', 'dispatched', 'delivered'] } } },
    { $group: { _id: null, totalOrders: { $sum: 1 }, totalKgSold: { $sum: '$quantityKg' }, revenue: { $sum: '$totalAmount' } } },
  ]);
  return {
    batch,
    orders,
    summary: {
      totalOrders: summary?.totalOrders || 0,
      totalKgSold: summary?.totalKgSold || 0,
      kgLeft: batch.availableKg,
      revenue: summary?.revenue || 0,
    },
  };
}

module.exports = {
  listBatches, latestBatches, getBatch, createBatch, updateBatch,
  deleteBatch, updateBatchStatus, myBatches, batchOrders,
};
