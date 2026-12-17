const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { generateKeyPair, exportJWK, SignJWT } = require('jose');

const User = require('../src/modules/user/user.model');
const Crop = require('../src/modules/crop/crop.model');
const Batch = require('../src/modules/batch/batch.model');
const Order = require('../src/modules/order/order.model');
const Payment = require('../src/modules/payment/payment.model');

let mongo;
let apiServer;
let jwksServer;
let sslServer;
let base;
let issuer;
let privateKey;
const tokens = {};
const ids = {};

async function makeToken(user) {
  return new SignJWT({ email: user.email, name: user.name, role: user.role })
    .setProtectedHeader({ alg: 'EdDSA', kid: 'test-key' })
    .setIssuer(issuer)
    .setAudience(issuer)
    .setSubject(String(user._id))
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(privateKey);
}

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function callback(path, fields) {
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
    redirect: 'manual',
  });
  return { status: res.status, location: res.headers.get('location') || '' };
}

const future = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());

  // Mock BetterAuth JWKS endpoint
  const pair = await generateKeyPair('EdDSA');
  privateKey = pair.privateKey;
  const publicJwk = await exportJWK(pair.publicKey);
  Object.assign(publicJwk, { kid: 'test-key', alg: 'EdDSA', use: 'sig' });
  jwksServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ keys: [publicJwk] }));
  });
  await new Promise((r) => jwksServer.listen(0, '127.0.0.1', r));
  issuer = `http://127.0.0.1:${jwksServer.address().port}`;
  process.env.BETTER_AUTH_URL = issuer;
  process.env.CLIENT_URL = 'http://localhost:3000';
  delete process.env.GEMINI_API_KEY;

  // Mock SSLCommerz init + validation APIs
  sslServer = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (url.pathname === '/gwprocess/v4/api.php') {
      res.end(JSON.stringify({ status: 'SUCCESS', GatewayPageURL: 'https://sandbox.example/pay' }));
    } else if (url.pathname === '/validator/api/validationserverAPI.php') {
      const valId = url.searchParams.get('val_id') || '';
      const tranId = valId.replace(/^valid:/, '');
      const order = await Order.findOne({ tranId }).lean();
      if (!order || valId.startsWith('invalid')) {
        res.end(JSON.stringify({ status: 'INVALID_TRANSACTION' }));
      } else {
        res.end(JSON.stringify({
          status: 'VALID', tran_id: order.tranId, amount: String(order.totalAmount),
          currency: 'BDT', card_type: 'bKash',
        }));
      }
    } else {
      res.end(JSON.stringify({}));
    }
  });
  await new Promise((r) => sslServer.listen(0, '127.0.0.1', r));
  process.env.SSLCOMMERZ_BASE_URL = `http://127.0.0.1:${sslServer.address().port}`;
  process.env.SSLCOMMERZ_STORE_ID = 'testbox';
  process.env.SSLCOMMERZ_STORE_PASSWORD = 'qwerty';

  const app = require('../src/app');
  apiServer = app.listen(0, '127.0.0.1');
  await new Promise((r) => apiServer.once('listening', r));
  base = `http://127.0.0.1:${apiServer.address().port}`;
  process.env.SERVER_URL = base;

  // Seed users / crops / batches
  const users = {};
  for (const u of [
    { name: 'Admin', email: 'admin@test.com', role: 'admin' },
    { name: 'Operator One', email: 'op@test.com', role: 'operator', isVerified: true, farmName: 'Test Farm', district: 'Rajshahi' },
    { name: 'Operator Pending', email: 'pending@test.com', role: 'operator', isVerified: false, farmName: 'Pending Farm' },
    { name: 'Buyer One', email: 'buyer@test.com', role: 'user', district: 'Dhaka' },
    { name: 'Buyer Two', email: 'buyer2@test.com', role: 'user', district: 'Khulna' },
  ]) {
    users[u.email] = await User.create(u);
    tokens[u.role === 'operator' && !u.isVerified ? 'pending' : u.email.split('@')[0]] = await makeToken(users[u.email]);
  }

  const mango = await Crop.create({ name: 'Himsagar Mango', category: 'Fruit', season: 'May to July' });
  const rice = await Crop.create({ name: 'Chinigura Rice', category: 'Rice & Grain', season: 'Nov' });
  const inactive = await Crop.create({ name: 'Old Crop', category: 'Spice', isActive: false });
  ids.mango = mango._id; ids.rice = rice._id; ids.inactive = inactive._id;

  const operator = users['op@test.com'];
  const makeBatch = (overrides) => Batch.create({
    cropId: mango._id, cropName: mango.name, category: mango.category,
    title: 'Rajshahi Himsagar Mango batch', district: 'Rajshahi', harvestDate: future(20),
    totalKg: 1000, availableKg: 1000, pricePerKg: 120, minOrderKg: 5, deliveryCharge: 80,
    status: 'open', operatorName: operator.name, operatorEmail: operator.email, farmName: operator.farmName,
    ...overrides,
  });

  ids.mainBatch = (await makeBatch({}))._id;
  for (let i = 0; i < 11; i += 1) {
    await makeBatch({
      title: `Mango batch ${i}`,
      district: i % 2 ? 'Rajshahi' : 'Dinajpur',
      pricePerKg: 100 + i * 10,
      cropId: i % 3 === 0 ? rice._id : mango._id,
      cropName: i % 3 === 0 ? rice.name : mango.name,
      category: i % 3 === 0 ? rice.category : mango.category,
    });
  }
  ids.smallBatch = (await makeBatch({ title: 'Tiny mango batch', totalKg: 5, availableKg: 5, minOrderKg: 1 }))._id;
});

after(async () => {
  apiServer.close();
  jwksServer.close();
  sslServer.close();
  await mongoose.disconnect();
  await mongo.stop();
});

test('health + server-side pagination (9 per page)', async () => {
  const health = await api('/api/health');
  assert.equal(health.status, 200);
  const page1 = await api('/api/batches');
  assert.equal(page1.data.batches.length, 9);
  assert.ok(page1.data.total >= 13);
  assert.equal(page1.data.totalPages, Math.ceil(page1.data.total / 9));
  const page2 = await api('/api/batches?page=2');
  assert.ok(page2.data.batches.length >= 1);
  assert.notEqual(page2.data.batches[0]._id, page1.data.batches[0]._id);
});

test('server-side search, filter and sort', async () => {
  const res = await api('/api/batches?search=mango&category=Fruit&district=Rajshahi&sort=price-asc&limit=50');
  assert.ok(res.data.batches.length > 0);
  for (const b of res.data.batches) {
    assert.equal(b.category, 'Fruit');
    assert.equal(b.district, 'Rajshahi');
  }
  const prices = res.data.batches.map((b) => b.pricePerKg);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
});

test('role middlewares: 401 without token, 403 with wrong role / unverified operator', async () => {
  const body = {
    cropId: ids.mango, title: 'New batch', district: 'Rajshahi',
    harvestDate: future(30).toISOString(), totalKg: 500, pricePerKg: 110, minOrderKg: 5, deliveryCharge: 70,
  };
  assert.equal((await api('/api/batches', { method: 'POST', body })).status, 401);
  assert.equal((await api('/api/batches', { method: 'POST', token: tokens.buyer, body })).status, 403);
  const pending = await api('/api/batches', { method: 'POST', token: tokens.pending, body });
  assert.equal(pending.status, 403);
  assert.match(pending.data.message, /verification/);
  const created = await api('/api/batches', { method: 'POST', token: tokens.op, body });
  assert.equal(created.status, 201);
  assert.equal(created.data.data.availableKg, 500);
  assert.equal(created.data.data.status, 'open');
  const inactive = await api('/api/batches', { method: 'POST', token: tokens.op, body: { ...body, cropId: ids.inactive } });
  assert.equal(inactive.status, 400);
});

test('admin crop CRUD and used-crop delete protection', async () => {
  assert.equal((await api('/api/crops', { method: 'POST', token: tokens.buyer, body: { name: 'X', category: 'Fruit' } })).status, 403);
  const created = await api('/api/crops', { method: 'POST', token: tokens.admin, body: { name: 'Test Lychee', category: 'Fruit' } });
  assert.equal(created.status, 201);
  const removed = await api(`/api/crops/${created.data.data._id}`, { method: 'DELETE', token: tokens.admin });
  assert.equal(removed.status, 200);
  const used = await api(`/api/crops/${ids.mango}`, { method: 'DELETE', token: tokens.admin });
  assert.equal(used.status, 409);
});

test('order validation, server total, payment settlement and idempotency', async () => {
  const orderBody = {
    batchId: ids.mainBatch, quantityKg: 10,
    buyerPhone: '01700000000', deliveryDistrict: 'Dhaka', deliveryAddress: 'Mirpur, Dhaka',
  };
  assert.equal((await api('/api/orders', { method: 'POST', token: tokens.buyer, body: { ...orderBody, quantityKg: 2 } })).status, 400);
  assert.equal((await api('/api/orders', { method: 'POST', token: tokens.buyer, body: { ...orderBody, quantityKg: 5.5 } })).status, 400);
  assert.equal((await api('/api/orders', { method: 'POST', token: tokens.buyer, body: { ...orderBody, quantityKg: 99999 } })).status, 400);
  assert.equal((await api('/api/orders', { method: 'POST', token: tokens.op, body: orderBody })).status, 403);

  const beforeBatch = await Batch.findById(ids.mainBatch).lean();
  const created = await api('/api/orders', { method: 'POST', token: tokens.buyer, body: orderBody });
  assert.equal(created.status, 201);
  assert.equal(created.data.data.totalAmount, 10 * 120 + 80);
  assert.equal(created.data.gatewayUrl, 'https://sandbox.example/pay');
  const tranId = created.data.data.tranId;

  const success = await callback('/api/payment/success', { tran_id: tranId, val_id: `valid:${tranId}` });
  assert.equal(success.status, 302);
  assert.match(success.location, /\/payment\/success/);
  let order = await Order.findOne({ tranId }).lean();
  assert.equal(order.status, 'confirmed');
  assert.equal(order.paymentStatus, 'paid');
  let batch = await Batch.findById(ids.mainBatch).lean();
  assert.equal(batch.availableKg, beforeBatch.availableKg - 10);
  assert.equal(await Payment.countDocuments({ tranId, status: 'VALID' }), 1);

  // Duplicate callback must not decrement again.
  await callback('/api/payment/success', { tran_id: tranId, val_id: `valid:${tranId}` });
  batch = await Batch.findById(ids.mainBatch).lean();
  assert.equal(batch.availableKg, beforeBatch.availableKg - 10);
  ids.confirmedOrder = order._id;
});

test('no overselling: second payer of the last kg becomes refund pending', async () => {
  const mkOrder = async (token) => {
    const res = await api('/api/orders', {
      method: 'POST', token,
      body: { batchId: ids.smallBatch, quantityKg: 5, buyerPhone: '017', deliveryDistrict: 'Dhaka', deliveryAddress: 'Dhaka' },
    });
    assert.equal(res.status, 201);
    return res.data.data.tranId;
  };
  const first = await mkOrder(tokens.buyer);
  const second = await mkOrder(tokens.buyer2);
  await callback('/api/payment/success', { tran_id: first, val_id: `valid:${first}` });
  const secondResult = await callback('/api/payment/success', { tran_id: second, val_id: `valid:${second}` });
  assert.match(secondResult.location, /reason=sold-out-refund/);
  const secondOrder = await Order.findOne({ tranId: second }).lean();
  assert.equal(secondOrder.status, 'cancelled');
  assert.equal(secondOrder.paymentStatus, 'refund_pending');
  const batch = await Batch.findById(ids.smallBatch).lean();
  assert.equal(batch.availableKg, 0);
});

test('failed payment marks order failed and records FAILED payment', async () => {
  const created = await api('/api/orders', {
    method: 'POST', token: tokens.buyer,
    body: { batchId: ids.mainBatch, quantityKg: 5, buyerPhone: '017', deliveryDistrict: 'Dhaka', deliveryAddress: 'Dhaka' },
  });
  const tranId = created.data.data.tranId;
  const fail = await callback('/api/payment/fail', { tran_id: tranId });
  assert.match(fail.location, /\/payment\/fail/);
  const order = await Order.findOne({ tranId }).lean();
  assert.equal(order.status, 'failed');
  assert.equal(await Payment.countDocuments({ tranId, status: 'FAILED' }), 1);
});

test('batch status flow moves orders; invalid transitions are rejected', async () => {
  const dispatched = await api(`/api/batches/${ids.mainBatch}/status`, {
    method: 'PATCH', token: tokens.op, body: { status: 'dispatched' },
  });
  assert.equal(dispatched.status, 200);
  let order = await Order.findById(ids.confirmedOrder).lean();
  assert.equal(order.status, 'dispatched');

  const delivered = await api(`/api/batches/${ids.mainBatch}/status`, {
    method: 'PATCH', token: tokens.op, body: { status: 'delivered' },
  });
  assert.equal(delivered.status, 200);
  order = await Order.findById(ids.confirmedOrder).lean();
  assert.equal(order.status, 'delivered');

  const invalid = await api(`/api/batches/${ids.mainBatch}/status`, {
    method: 'PATCH', token: tokens.op, body: { status: 'cancelled' },
  });
  assert.equal(invalid.status, 400);
});

test('aggregation stats for operator and admin', async () => {
  const opStats = await api('/api/operator/stats', { token: tokens.op });
  assert.equal(opStats.status, 200);
  assert.ok(opStats.data.data.totalBatches >= 13);
  assert.ok(opStats.data.data.totalRevenue > 0);
  const adminStats = await api('/api/admin/stats', { token: tokens.admin });
  assert.equal(adminStats.status, 200);
  assert.ok(adminStats.data.data.totalUsers >= 5);
  assert.ok(adminStats.data.data.revenueByCategory.length > 0);
  assert.equal((await api('/api/admin/stats', { token: tokens.buyer })).status, 403);
});

test('AI endpoint is buyer-only and fails friendly without a Gemini key', async () => {
  assert.equal((await api('/api/ai/assistant', { method: 'POST', token: tokens.op, body: { question: 'mango?' } })).status, 403);
  const res = await api('/api/ai/assistant', { method: 'POST', token: tokens.buyer, body: { question: 'mango?' } });
  assert.equal(res.status, 503);
  assert.match(res.data.message, /GEMINI_API_KEY/);
});

test('profile update cannot change role; orders are isolated per buyer', async () => {
  const updated = await api('/api/profile', {
    method: 'PATCH', token: tokens.buyer, body: { name: 'Buyer Renamed', role: 'admin' },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.data.name, 'Buyer Renamed');
  assert.equal(updated.data.data.role, 'user');

  const mine = await api('/api/orders/my', { token: tokens.buyer });
  const theirs = await api('/api/orders/my', { token: tokens.buyer2 });
  assert.ok(mine.data.data.length > theirs.data.data.length);
  assert.ok(theirs.data.data.every((o) => o.buyerEmail === 'buyer2@test.com'));
});
