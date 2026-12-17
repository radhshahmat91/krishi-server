const crypto = require('crypto');
const Order = require('./order.model');
const Batch = require('../batch/batch.model');
const AppError = require('../../utils/AppError');
const paymentService = require('../payment/payment.service');

async function createOrder(buyer, body) {
  const { batchId, quantityKg, buyerPhone, deliveryAddress, deliveryDistrict } = body || {};
  if (!batchId) throw new AppError(400, 'Batch is required.');
  if (!buyerPhone || !deliveryAddress || !deliveryDistrict) {
    throw new AppError(400, 'Phone, delivery district and delivery address are required.');
  }
  const batch = await Batch.findById(batchId);
  if (!batch) throw new AppError(404, 'Harvest batch not found.');
  if (batch.status !== 'open') throw new AppError(400, 'This batch is not open for pre-orders.');
  if (new Date(batch.harvestDate) <= new Date()) throw new AppError(400, 'Orders for this batch have closed (harvest date passed).');
  if (batch.availableKg <= 0) throw new AppError(400, 'This batch is sold out.');

  const qty = Number(quantityKg);
  if (!Number.isInteger(qty)) throw new AppError(400, 'Quantity must be a whole number of kg.');
  if (qty < batch.minOrderKg) throw new AppError(400, `Minimum order for this batch is ${batch.minOrderKg} kg.`);
  if (qty > batch.availableKg) throw new AppError(400, `Only ${batch.availableKg} kg is available in this batch.`);

  // totalAmount is always calculated on the server, never taken from the client.
  const totalAmount = qty * batch.pricePerKg + batch.deliveryCharge;
  const tranId = `KH${Date.now()}${crypto.randomBytes(4).toString('hex')}`.slice(0, 30);

  const order = await Order.create({
    batchId: batch._id,
    batchTitle: batch.title,
    cropName: batch.cropName,
    image: batch.image,
    harvestDate: batch.harvestDate,
    operatorEmail: batch.operatorEmail,
    farmName: batch.farmName,
    buyerName: buyer.name,
    buyerEmail: buyer.email,
    buyerPhone,
    deliveryAddress,
    deliveryDistrict,
    quantityKg: qty,
    pricePerKg: batch.pricePerKg,
    deliveryCharge: batch.deliveryCharge,
    totalAmount,
    status: 'pending',
    paymentStatus: 'unpaid',
    tranId,
  });

  const gatewayUrl = await paymentService.initPayment(order);
  return { order, gatewayUrl };
}

async function myOrders(buyerEmail, query = {}) {
  const filter = { buyerEmail };
  if (query.status && query.status !== 'all') filter.status = query.status;
  return Order.find(filter).sort({ createdAt: -1 }).lean();
}

async function getMyOrderByTranId(buyerEmail, tranId) {
  const order = await Order.findOne({ tranId, buyerEmail }).lean();
  if (!order) throw new AppError(404, 'Order not found.');
  return order;
}

async function userStats(buyerEmail) {
  const [result] = await Order.aggregate([
    { $match: { buyerEmail } },
    {
      $group: {
        _id: null,
        totalOrders: { $sum: 1 },
        activeOrders: { $sum: { $cond: [{ $in: ['$status', ['confirmed', 'dispatched']] }, 1, 0] } },
        totalKgPurchased: {
          $sum: { $cond: [{ $in: ['$status', ['confirmed', 'dispatched', 'delivered']] }, '$quantityKg', 0] },
        },
        totalSpent: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$totalAmount', 0] } },
      },
    },
  ]);
  return {
    totalOrders: result?.totalOrders || 0,
    activeOrders: result?.activeOrders || 0,
    totalKgPurchased: result?.totalKgPurchased || 0,
    totalSpent: result?.totalSpent || 0,
  };
}

module.exports = { createOrder, myOrders, getMyOrderByTranId, userStats };
