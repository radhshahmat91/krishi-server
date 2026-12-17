const Payment = require('./payment.model');
const Order = require('../order/order.model');
const Batch = require('../batch/batch.model');
const AppError = require('../../utils/AppError');

const sslBase = () => (process.env.SSLCOMMERZ_BASE_URL || 'https://sandbox.sslcommerz.com').replace(/\/$/, '');
const serverUrl = () => (process.env.SERVER_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/$/, '');
const clientUrl = () => (process.env.CLIENT_URL || 'http://localhost:3000').split(',')[0].trim().replace(/\/$/, '');

function sslCredentials() {
  const storeId = process.env.SSLCOMMERZ_STORE_ID;
  const storePassword = process.env.SSLCOMMERZ_STORE_PASSWORD;
  if (!storeId || !storePassword) {
    throw new AppError(500, 'SSLCommerz is not configured. Set SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD in server/.env.');
  }
  return { storeId, storePassword };
}

/** Start an SSLCommerz (sandbox) session and return the GatewayPageURL. */
async function initPayment(order) {
  const { storeId, storePassword } = sslCredentials();
  const form = new URLSearchParams({
    store_id: storeId,
    store_passwd: storePassword,
    total_amount: String(order.totalAmount),
    currency: 'BDT',
    tran_id: order.tranId,
    success_url: `${serverUrl()}/api/payment/success`,
    fail_url: `${serverUrl()}/api/payment/fail`,
    cancel_url: `${serverUrl()}/api/payment/cancel`,
    ipn_url: `${serverUrl()}/api/payment/ipn`,
    cus_name: order.buyerName,
    cus_email: order.buyerEmail,
    cus_add1: order.deliveryAddress,
    cus_city: order.deliveryDistrict,
    cus_country: 'Bangladesh',
    cus_phone: order.buyerPhone,
    shipping_method: 'NO',
    product_name: order.cropName,
    product_category: 'Farm Produce',
    product_profile: 'general',
  });

  let data;
  try {
    const response = await fetch(`${sslBase()}/gwprocess/v4/api.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    data = await response.json();
  } catch (err) {
    throw new AppError(502, 'Could not reach SSLCommerz. Please try again in a moment.');
  }
  if (!data || data.status !== 'SUCCESS' || !data.GatewayPageURL) {
    throw new AppError(502, `SSLCommerz could not start the payment${data?.failedreason ? `: ${data.failedreason}` : '.'}`);
  }
  return data.GatewayPageURL;
}

/** Validate a transaction with SSLCommerz using val_id. Never trust the callback body alone. */
async function validatePayment(valId) {
  const { storeId, storePassword } = sslCredentials();
  const params = new URLSearchParams({ val_id: valId, store_id: storeId, store_passwd: storePassword, format: 'json' });
  const response = await fetch(`${sslBase()}/validator/api/validationserverAPI.php?${params.toString()}`);
  return response.json();
}

async function recordPayment(order, { status, valId = '', cardType = '' }) {
  const existing = await Payment.findOne({ tranId: order.tranId, status, ...(valId ? { valId } : {}) });
  if (existing) return existing;
  const batch = await Batch.findById(order.batchId).select('category').lean();
  return Payment.create({
    orderId: order._id,
    batchId: order.batchId,
    tranId: order.tranId,
    valId,
    amount: order.totalAmount,
    currency: 'BDT',
    status,
    cardType,
    buyerEmail: order.buyerEmail,
    operatorEmail: order.operatorEmail,
    cropName: order.cropName,
    category: batch?.category || '',
  });
}

/**
 * Settle a successful callback/IPN.
 * Challenge 4 (no overselling): availableKg is reduced with ONE atomic,
 * conditional update. If the kg is gone, the paid order becomes
 * cancelled / refund_pending instead of being confirmed.
 */
async function settleSuccess(body) {
  const tranId = body?.tran_id;
  const valId = body?.val_id;
  if (!tranId || !valId) throw new AppError(400, 'Missing transaction details from SSLCommerz.');

  const order = await Order.findOne({ tranId });
  if (!order) throw new AppError(404, 'Order not found for this transaction.');
  if (order.paymentStatus === 'paid' && order.status === 'confirmed') {
    return { outcome: 'already-confirmed', order };
  }
  if (order.paymentStatus === 'refund_pending') return { outcome: 'refund-pending', order };

  const validation = await validatePayment(valId);
  const amountMatches = Math.abs(Number(validation.amount) - Number(order.totalAmount)) < 0.01;
  const isValid =
    ['VALID', 'VALIDATED'].includes(validation.status) &&
    validation.tran_id === order.tranId &&
    amountMatches &&
    (validation.currency || 'BDT') === 'BDT';

  if (!isValid) {
    order.status = 'failed';
    order.paymentStatus = 'unpaid';
    await order.save();
    await recordPayment(order, { status: 'FAILED', valId, cardType: validation.card_type || '' });
    return { outcome: 'invalid', order };
  }

  const updatedBatch = await Batch.findOneAndUpdate(
    { _id: order.batchId, status: 'open', availableKg: { $gte: order.quantityKg } },
    { $inc: { availableKg: -order.quantityKg } },
    { returnDocument: 'after' }
  );

  await recordPayment(order, { status: 'VALID', valId, cardType: validation.card_type || body.card_type || '' });

  if (!updatedBatch) {
    order.status = 'cancelled';
    order.paymentStatus = 'refund_pending';
    await order.save();
    return { outcome: 'sold-out-refund', order };
  }

  order.status = 'confirmed';
  order.paymentStatus = 'paid';
  await order.save();
  return { outcome: 'confirmed', order };
}

async function settleFailure(body, kind) {
  const tranId = body?.tran_id;
  const order = tranId ? await Order.findOne({ tranId }) : null;
  if (order && order.paymentStatus !== 'paid') {
    order.status = 'failed';
    order.paymentStatus = 'unpaid';
    await order.save();
    await recordPayment(order, {
      status: kind === 'cancel' ? 'CANCELLED' : 'FAILED',
      valId: body?.val_id || '',
      cardType: body?.card_type || '',
    });
  }
  return order;
}

async function myPayments(buyerEmail) {
  return Payment.find({ buyerEmail }).sort({ createdAt: -1 }).lean();
}

async function allTransactions(query = {}) {
  const filter = {};
  if (query.status) filter.status = query.status;
  const [transactions, revenue] = await Promise.all([
    Payment.find(filter).sort({ createdAt: -1 }).lean(),
    Payment.aggregate([
      { $match: { status: 'VALID' } },
      { $group: { _id: null, totalValidRevenue: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]),
  ]);
  return {
    transactions,
    totalValidRevenue: revenue[0]?.totalValidRevenue || 0,
    validCount: revenue[0]?.count || 0,
  };
}

module.exports = { initPayment, validatePayment, settleSuccess, settleFailure, myPayments, allTransactions, clientUrl };
