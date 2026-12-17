/**
 * KrishiHaat seed script.
 * Creates test accounts (through BetterAuth, so passwords are hashed correctly),
 * 11 crops, 13 batches (open / sold out / dispatched / delivered / cancelled)
 * and paid orders + payments so every dashboard flow can be checked quickly.
 *
 * Usage:  npm run seed
 * Warning: it clears crops/batches/orders/payments and recreates the test
 * accounts. Run it once on a fresh database. In production you must also set
 * SEED_ALLOW_PRODUCTION=yes.
 */
import 'dotenv/config';
import { createRequire } from 'module';
import { MongoClient } from 'mongodb';
import { betterAuth } from 'better-auth';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';

const require = createRequire(import.meta.url);
const mongoose = require('mongoose');
const Crop = require('./modules/crop/crop.model');
const Batch = require('./modules/batch/batch.model');
const Order = require('./modules/order/order.model');
const Payment = require('./modules/payment/payment.model');
const User = require('./modules/user/user.model');

if (!process.env.MONGODB_URI) {
  console.error('MONGODB_URI is missing in server/.env');
  process.exit(1);
}
if (process.env.NODE_ENV === 'production' && process.env.SEED_ALLOW_PRODUCTION !== 'yes') {
  console.error('Refusing to seed in production. Set SEED_ALLOW_PRODUCTION=yes if you really mean it.');
  process.exit(1);
}

const img = (id) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1200&q=80`;
const daysFromNow = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(10, 0, 0, 0);
  return d;
};

const TEST_USERS = [
  { name: 'KrishiHaat Admin', email: 'admin@krishihaat.com', password: 'Admin123', role: 'admin', phone: '01710000001', district: 'Dhaka', address: 'KrishiHaat Office, Dhaka', image: 'https://i.pravatar.cc/150?img=12' },
  { name: 'Abdul Karim', email: 'operator@krishihaat.com', password: 'Operator123', role: 'operator', phone: '01710000002', district: 'Rajshahi', address: 'Bagha, Rajshahi', farmName: 'Barind Mango Growers', isVerified: true, image: 'https://i.pravatar.cc/150?img=13' },
  { name: 'Fatema Begum', email: 'operator2@krishihaat.com', password: 'Operator123', role: 'operator', phone: '01710000003', district: 'Dinajpur', address: 'Birganj, Dinajpur', farmName: 'Green Delta Farmers Cooperative', isVerified: true, image: 'https://i.pravatar.cc/150?img=47' },
  { name: 'Rahim Uddin', email: 'operator3@krishihaat.com', password: 'Operator123', role: 'operator', phone: '01710000004', district: 'Satkhira', address: 'Shyamnagar, Satkhira', farmName: 'Sundarban Honey Collectors', isVerified: false, image: 'https://i.pravatar.cc/150?img=15' },
  { name: 'Nusrat Jahan', email: 'user@krishihaat.com', password: 'User123', role: 'user', phone: '01710000005', district: 'Dhaka', address: 'House 12, Road 5, Mirpur, Dhaka', image: 'https://i.pravatar.cc/150?img=45' },
  { name: 'Tanvir Hasan', email: 'user2@krishihaat.com', password: 'User123', role: 'user', phone: '01710000006', district: 'Chattogram', address: 'Agrabad, Chattogram', image: 'https://i.pravatar.cc/150?img=22' },
];

const CROPS = [
  { name: 'Himsagar Mango', category: 'Fruit', season: 'May to July', image: img('photo-1553279768-865429fa0078'), description: 'The king of Rajshahi mangoes — fibreless, fragrant and naturally ripened on the tree.' },
  { name: 'Bombay Lychee', category: 'Fruit', season: 'May to June', image: img('photo-1542838132-92c53300491e'), description: 'Sweet, juicy Dinajpur lychees picked at dawn and packed the same morning.' },
  { name: 'Chinigura Rice', category: 'Rice & Grain', season: 'November to December', image: img('photo-1500382017468-9049fed747ef'), description: 'Aromatic short-grain rice from Sherpur, sun-dried and milled in small batches.' },
  { name: 'Sundarbans Honey', category: 'Honey & Dairy', season: 'Year round', image: img('photo-1587049352846-4a222e784d38'), description: 'Raw wild honey collected by mawalis from the Sundarbans mangrove forest.' },
  { name: 'Hilsa Fish', category: 'Fish', season: 'June to October', image: img('photo-1519708227418-c8fd9a32b7a2'), description: 'River hilsa from Barisal, iced within an hour of catch.' },
  { name: 'Desi Tomato', category: 'Vegetable', season: 'November to February', image: img('photo-1546094096-0df4bcaaa337'), description: 'Vine-ripened desi tomatoes from Jashore, no carbide, no cold-storage weeks.' },
  { name: 'Honey Queen Pineapple', category: 'Fruit', season: 'June to August', image: img('photo-1550258987-190a2d41a8ba'), description: 'Tangail pineapples so sweet they need no sugar or salt.' },
  { name: 'Sagor Banana', category: 'Fruit', season: 'Year round', image: img('photo-1571771894821-ce9b6c11b08e'), description: 'Naturally ripened Sagor bananas from Narsingdi homestead gardens.' },
  { name: 'Desi Potato', category: 'Vegetable', season: 'January to March', image: img('photo-1518977676601-b53f82aba655'), description: 'Freshly dug Munshiganj potatoes, cured and graded by hand.' },
  { name: 'Dry Red Chilli', category: 'Spice', season: 'February to April', image: img('photo-1596040033229-a9821ebd058d'), description: 'Sun-dried Bogura chillies with deep colour and honest heat.' },
  { name: 'Jackfruit', category: 'Fruit', season: 'June to July', image: img('photo-1490474418585-ba9bad8fd0ea'), description: 'Giant ripe jackfruits from Gazipur, sold by the kg of prepared bulbs.' },
];

// soldQuantities = kg already sold per order; availableKg = totalKg - sum(soldQuantities)
const BATCHES = [
  { crop: 'Himsagar Mango', title: 'Rajshahi Himsagar Mango — Early Harvest', district: 'Rajshahi', operator: 'operator@krishihaat.com', harvestInDays: 18, totalKg: 2000, pricePerKg: 120, minOrderKg: 5, deliveryCharge: 80, status: 'open', sold: [150, 100, 100], description: 'Early-season Himsagar from our Bagha orchards. Fruit is bagged on the tree, harvested at full maturity and packed in ventilated cartons within six hours.' },
  { crop: 'Himsagar Mango', title: 'Chapainawabganj Himsagar — Premium Grade', district: 'Chapainawabganj', operator: 'operator@krishihaat.com', harvestInDays: 25, totalKg: 1500, pricePerKg: 135, minOrderKg: 5, deliveryCharge: 80, status: 'open', sold: [], description: 'Premium-grade, hand-selected Himsagar (350g+ per fruit) from century-old orchards. Pre-order now, we pick only what is sold.' },
  { crop: 'Bombay Lychee', title: 'Dinajpur Bombay Lychee — Dawn Picked', district: 'Dinajpur', operator: 'operator2@krishihaat.com', harvestInDays: 12, totalKg: 800, pricePerKg: 220, minOrderKg: 3, deliveryCharge: 100, status: 'open', sold: [90, 90], description: 'Bombay lychees picked at dawn while the skin is still cool, so they arrive sweet and un-browned.' },
  { crop: 'Chinigura Rice', title: 'Sherpur Chinigura Rice — New Aman', district: 'Sherpur', operator: 'operator2@krishihaat.com', harvestInDays: 40, totalKg: 3000, pricePerKg: 95, minOrderKg: 10, deliveryCharge: 120, status: 'open', sold: [100, 50], description: 'New-season aromatic Chinigura, sun-dried on our own yard and milled only after your pre-order.' },
  { crop: 'Sundarbans Honey', title: 'Sundarbans Raw Honey — Spring Collection', district: 'Satkhira', operator: 'operator2@krishihaat.com', harvestInDays: 9, totalKg: 120, pricePerKg: 650, minOrderKg: 1, deliveryCharge: 60, status: 'open', sold: [60, 60], description: 'Raw, unheated spring honey from the mangrove forest. This small collection sold out fast — join the next batch early.' },
  { crop: 'Hilsa Fish', title: 'Barisal River Hilsa — 800g+ Grade', district: 'Barisal', operator: 'operator2@krishihaat.com', harvestInDays: 6, totalKg: 500, pricePerKg: 1450, minOrderKg: 2, deliveryCharge: 150, status: 'open', sold: [40, 50], description: 'River hilsa iced within an hour of catch and delivered in insulated boxes. Price is per kg of whole fish.' },
  { crop: 'Desi Tomato', title: 'Jashore Desi Tomato — Vine Ripened', district: 'Jashore', operator: 'operator@krishihaat.com', harvestInDays: 8, totalKg: 1200, pricePerKg: 55, minOrderKg: 5, deliveryCharge: 70, status: 'open', sold: [150, 150], description: 'Vine-ripened desi tomatoes with real tomato taste — picked red, not gassed green.' },
  { crop: 'Honey Queen Pineapple', title: 'Tangail Honey Queen Pineapple', district: 'Tangail', operator: 'operator2@krishihaat.com', harvestInDays: 15, totalKg: 1000, pricePerKg: 70, minOrderKg: 5, deliveryCharge: 80, status: 'open', sold: [], description: 'Honey Queen pineapples from the red soil of Madhupur. Sold by kg, roughly 2-3 fruit per 5 kg order.' },
  { crop: 'Sagor Banana', title: 'Narsingdi Sagor Banana — Naturally Ripened', district: 'Narsingdi', operator: 'operator@krishihaat.com', harvestInDays: 10, totalKg: 900, pricePerKg: 60, minOrderKg: 5, deliveryCharge: 70, status: 'open', sold: [70, 70], description: 'Bananas ripened in straw, never with carbide. Sweet, firm and safe for children.' },
  { crop: 'Desi Potato', title: 'Munshiganj Desi Potato — Freshly Dug', district: 'Munshiganj', operator: 'operator2@krishihaat.com', harvestInDays: 30, totalKg: 5000, pricePerKg: 38, minOrderKg: 10, deliveryCharge: 100, status: 'open', sold: [200, 100], description: 'Freshly dug potatoes, cured for a week and graded. Ideal for households and small restaurants.' },
  { crop: 'Dry Red Chilli', title: 'Bogura Dry Red Chilli — Sun Dried', district: 'Bogura', operator: 'operator@krishihaat.com', harvestInDays: -3, totalKg: 600, pricePerKg: 380, minOrderKg: 2, deliveryCharge: 90, status: 'dispatched', sold: [90, 90], description: 'Sun-dried chillies with deep red colour. This batch has been dispatched to buyers.' },
  { crop: 'Himsagar Mango', title: 'Rajshahi Himsagar — First Pick (Delivered)', district: 'Rajshahi', operator: 'operator@krishihaat.com', harvestInDays: -12, totalKg: 1000, pricePerKg: 115, minOrderKg: 5, deliveryCharge: 80, status: 'delivered', sold: [150, 150], description: 'Our first Himsagar pick of the season, already delivered to pre-order buyers.' },
  { crop: 'Sundarbans Honey', title: 'Sundarbans Honey — Cancelled (Storm)', district: 'Satkhira', operator: 'operator2@krishihaat.com', harvestInDays: 5, totalKg: 500, pricePerKg: 620, minOrderKg: 1, deliveryCharge: 60, status: 'cancelled', sold: [120], description: 'This collection was cancelled after storm damage in the forest. Paid orders are marked refund pending.' },
];

async function main() {
  const mongoClient = new MongoClient(process.env.MONGODB_URI);
  await mongoClient.connect();
  const db = mongoClient.db();
  await mongoose.connect(process.env.MONGODB_URI);

  // BetterAuth instance mirroring client/src/lib/auth.js (keep additionalFields in sync).
  const auth = betterAuth({
    appName: 'KrishiHaat',
    baseURL: process.env.BETTER_AUTH_URL || 'http://localhost:3000',
    secret: process.env.BETTER_AUTH_SECRET,
    database: mongodbAdapter(db, { client: mongoClient, usePlural: true, transaction: false }),
    emailAndPassword: { enabled: true, minPasswordLength: 6 },
    user: {
      additionalFields: {
        role: { type: 'string', required: false, defaultValue: 'user', input: true },
        phone: { type: 'string', required: false, defaultValue: '', input: true },
        district: { type: 'string', required: false, defaultValue: '', input: true },
        address: { type: 'string', required: false, defaultValue: '', input: true },
        farmName: { type: 'string', required: false, defaultValue: '', input: true },
        isVerified: { type: 'boolean', required: false, defaultValue: false, input: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: { ...user, role: user.role === 'operator' ? 'operator' : 'user', isVerified: false },
          }),
        },
      },
    },
  });

  console.log('Clearing previous seed data...');
  await Promise.all([Crop.deleteMany({}), Batch.deleteMany({}), Order.deleteMany({}), Payment.deleteMany({})]);
  for (const u of TEST_USERS) {
    const existing = await db.collection('users').findOne({ email: u.email });
    if (existing) {
      await db.collection('accounts').deleteMany({ userId: existing._id });
      await db.collection('accounts').deleteMany({ userId: String(existing._id) });
      await db.collection('sessions').deleteMany({ userId: existing._id });
      await db.collection('users').deleteOne({ _id: existing._id });
    }
  }

  console.log('Creating test accounts through BetterAuth...');
  const usersByEmail = {};
  for (const u of TEST_USERS) {
    await auth.api.signUpEmail({
      body: {
        name: u.name, email: u.email, password: u.password, image: u.image,
        role: u.role === 'operator' ? 'operator' : 'user',
        phone: u.phone, district: u.district, address: u.address, farmName: u.farmName || '',
      },
    });
    // Admin role and operator verification are set directly, exactly like an admin would.
    const saved = await User.findOneAndUpdate(
      { email: u.email },
      { role: u.role, isVerified: Boolean(u.isVerified), emailVerified: true },
      { returnDocument: 'after' }
    ).lean();
    usersByEmail[u.email] = saved;
    console.log(`  ${u.role.padEnd(8)} ${u.email} / ${u.password}`);
  }

  console.log('Creating crops...');
  const crops = {};
  for (const c of CROPS) crops[c.name] = await Crop.create(c);

  console.log('Creating batches, orders and payments...');
  const buyers = [usersByEmail['user@krishihaat.com'], usersByEmail['user2@krishihaat.com']];
  const cardTypes = ['bKash', 'VISA', 'Nagad', 'Mastercard'];
  let tranCounter = 1000;
  let orderIndex = 0;

  for (const b of BATCHES) {
    const crop = crops[b.crop];
    const operator = usersByEmail[b.operator];
    const soldKg = b.sold.reduce((a, n) => a + n, 0);
    const batch = await Batch.create({
      cropId: crop._id, cropName: crop.name, category: crop.category,
      title: b.title, description: b.description, image: crop.image, district: b.district,
      harvestDate: daysFromNow(b.harvestInDays), totalKg: b.totalKg, availableKg: b.totalKg - soldKg,
      pricePerKg: b.pricePerKg, minOrderKg: b.minOrderKg, deliveryCharge: b.deliveryCharge,
      status: b.status, operatorName: operator.name, operatorEmail: operator.email, farmName: operator.farmName,
    });

    for (const qty of b.sold) {
      const buyer = buyers[orderIndex % buyers.length];
      orderIndex += 1;
      tranCounter += 1;
      const orderStatus =
        b.status === 'delivered' ? 'delivered'
        : b.status === 'dispatched' ? 'dispatched'
        : b.status === 'cancelled' ? 'cancelled'
        : 'confirmed';
      const order = await Order.create({
        batchId: batch._id, batchTitle: batch.title, cropName: batch.cropName, image: batch.image,
        harvestDate: batch.harvestDate, operatorEmail: batch.operatorEmail, farmName: batch.farmName,
        buyerName: buyer.name, buyerEmail: buyer.email, buyerPhone: buyer.phone,
        deliveryAddress: buyer.address, deliveryDistrict: buyer.district,
        quantityKg: qty, pricePerKg: batch.pricePerKg, deliveryCharge: batch.deliveryCharge,
        totalAmount: qty * batch.pricePerKg + batch.deliveryCharge,
        status: orderStatus,
        paymentStatus: b.status === 'cancelled' ? 'refund_pending' : 'paid',
        tranId: `KHSEED${tranCounter}`,
      });
      await Payment.create({
        orderId: order._id, batchId: batch._id, tranId: order.tranId, valId: `SEEDVAL${tranCounter}`,
        amount: order.totalAmount, currency: 'BDT', status: 'VALID',
        cardType: cardTypes[orderIndex % cardTypes.length],
        buyerEmail: buyer.email, operatorEmail: batch.operatorEmail,
        cropName: batch.cropName, category: batch.category,
      });
    }
  }

  // One failed payment attempt so payment history shows every status.
  const firstBatch = await Batch.findOne({ status: 'open' }).sort({ createdAt: 1 });
  const buyer = buyers[0];
  const failedOrder = await Order.create({
    batchId: firstBatch._id, batchTitle: firstBatch.title, cropName: firstBatch.cropName, image: firstBatch.image,
    harvestDate: firstBatch.harvestDate, operatorEmail: firstBatch.operatorEmail, farmName: firstBatch.farmName,
    buyerName: buyer.name, buyerEmail: buyer.email, buyerPhone: buyer.phone,
    deliveryAddress: buyer.address, deliveryDistrict: buyer.district,
    quantityKg: 5, pricePerKg: firstBatch.pricePerKg, deliveryCharge: firstBatch.deliveryCharge,
    totalAmount: 5 * firstBatch.pricePerKg + firstBatch.deliveryCharge,
    status: 'failed', paymentStatus: 'unpaid', tranId: 'KHSEEDFAILED1',
  });
  await Payment.create({
    orderId: failedOrder._id, batchId: firstBatch._id, tranId: failedOrder.tranId,
    amount: failedOrder.totalAmount, currency: 'BDT', status: 'FAILED', cardType: 'VISA',
    buyerEmail: buyer.email, operatorEmail: firstBatch.operatorEmail,
    cropName: firstBatch.cropName, category: firstBatch.category,
  });

  console.log('\nSeed complete:');
  console.log(`  crops: ${await Crop.countDocuments()}  batches: ${await Batch.countDocuments()}  orders: ${await Order.countDocuments()}  payments: ${await Payment.countDocuments()}  users: ${await User.countDocuments()}`);
  await mongoose.disconnect();
  await mongoClient.close();
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
