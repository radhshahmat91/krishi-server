const User = require('../user/user.model');
const Batch = require('../batch/batch.model');
const Order = require('../order/order.model');
const Payment = require('../payment/payment.model');
const AppError = require('../../utils/AppError');
const paymentService = require('../payment/payment.service');

/** Operator overview — every number comes from a MongoDB aggregation pipeline. */
async function operatorStats(operatorEmail) {
  const [batchAgg, orderAgg, revenueAgg] = await Promise.all([
    Batch.aggregate([
      { $match: { operatorEmail } },
      {
        $group: {
          _id: null,
          totalBatches: { $sum: 1 },
          openBatches: { $sum: { $cond: [{ $eq: ['$status', 'open'] }, 1, 0] } },
        },
      },
    ]),
    Order.aggregate([
      { $match: { operatorEmail, status: { $in: ['confirmed', 'dispatched', 'delivered'] } } },
      { $group: { _id: null, totalKgSold: { $sum: '$quantityKg' }, totalOrders: { $sum: 1 } } },
    ]),
    Payment.aggregate([
      { $match: { operatorEmail, status: 'VALID' } },
      { $group: { _id: null, totalRevenue: { $sum: '$amount' } } },
    ]),
  ]);
  return {
    totalBatches: batchAgg[0]?.totalBatches || 0,
    openBatches: batchAgg[0]?.openBatches || 0,
    totalKgSold: orderAgg[0]?.totalKgSold || 0,
    totalOrders: orderAgg[0]?.totalOrders || 0,
    totalRevenue: revenueAgg[0]?.totalRevenue || 0,
  };
}

/** Admin overview analytics — aggregation pipelines + a revenue-by-category chart series. */
async function adminStats() {
  const [userAgg, batchAgg, revenueAgg, revenueByCategory, ordersPerMonth] = await Promise.all([
    User.aggregate([
      {
        $group: {
          _id: null,
          totalUsers: { $sum: 1 },
          totalOperators: { $sum: { $cond: [{ $eq: ['$role', 'operator'] }, 1, 0] } },
          pendingOperators: {
            $sum: { $cond: [{ $and: [{ $eq: ['$role', 'operator'] }, { $eq: ['$isVerified', false] }] }, 1, 0] },
          },
          totalBuyers: { $sum: { $cond: [{ $eq: ['$role', 'user'] }, 1, 0] } },
        },
      },
    ]),
    Batch.aggregate([
      {
        $group: {
          _id: null,
          totalBatches: { $sum: 1 },
          openBatches: { $sum: { $cond: [{ $eq: ['$status', 'open'] }, 1, 0] } },
        },
      },
    ]),
    Payment.aggregate([
      { $match: { status: 'VALID' } },
      { $group: { _id: null, totalRevenue: { $sum: '$amount' }, validPayments: { $sum: 1 } } },
    ]),
    Payment.aggregate([
      { $match: { status: 'VALID' } },
      { $group: { _id: { $ifNull: ['$category', 'Other'] }, revenue: { $sum: '$amount' }, orders: { $sum: 1 } } },
      { $sort: { revenue: -1 } },
      { $project: { _id: 0, category: '$_id', revenue: 1, orders: 1 } },
    ]),
    Order.aggregate([
      { $match: { status: { $in: ['confirmed', 'dispatched', 'delivered'] } } },
      {
        $group: {
          _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } },
          orders: { $sum: 1 },
          revenue: { $sum: '$totalAmount' },
        },
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } },
    ]),
  ]);

  return {
    totalUsers: userAgg[0]?.totalUsers || 0,
    totalOperators: userAgg[0]?.totalOperators || 0,
    pendingOperators: userAgg[0]?.pendingOperators || 0,
    totalBuyers: userAgg[0]?.totalBuyers || 0,
    totalBatches: batchAgg[0]?.totalBatches || 0,
    openBatches: batchAgg[0]?.openBatches || 0,
    totalRevenue: revenueAgg[0]?.totalRevenue || 0,
    validPayments: revenueAgg[0]?.validPayments || 0,
    revenueByCategory,
    ordersPerMonth: ordersPerMonth.map((row) => ({
      month: `${row._id.year}-${String(row._id.month).padStart(2, '0')}`,
      orders: row.orders,
      revenue: row.revenue,
    })),
  };
}

async function listUsers(query = {}) {
  const filter = {};
  if (query.role) filter.role = query.role;
  return User.find(filter).sort({ createdAt: -1 }).lean();
}

async function setOperatorVerification(id, isVerified) {
  const user = await User.findById(id);
  if (!user) throw new AppError(404, 'User not found.');
  if (user.role !== 'operator') throw new AppError(400, 'Only operator accounts can be verified.');
  user.isVerified = Boolean(isVerified);
  await user.save();
  return user;
}

async function listAllBatches(query = {}) {
  const filter = {};
  if (query.status && query.status !== 'all') filter.status = query.status;
  return Batch.find(filter).sort({ createdAt: -1 }).lean();
}

module.exports = {
  operatorStats,
  adminStats,
  listUsers,
  setOperatorVerification,
  listAllBatches,
  allTransactions: paymentService.allTransactions,
};
