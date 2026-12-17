const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema(
  {
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
    batchTitle: { type: String, required: true },
    cropName: { type: String, required: true },
    image: { type: String, default: '' },
    harvestDate: { type: Date },
    operatorEmail: { type: String, required: true, lowercase: true, index: true },
    farmName: { type: String, default: '' },
    buyerName: { type: String, required: true },
    buyerEmail: { type: String, required: true, lowercase: true, index: true },
    buyerPhone: { type: String, required: true },
    deliveryAddress: { type: String, required: true },
    deliveryDistrict: { type: String, required: true },
    quantityKg: { type: Number, required: true, min: 1 },
    pricePerKg: { type: Number, required: true },
    deliveryCharge: { type: Number, required: true },
    totalAmount: { type: Number, required: true },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'dispatched', 'delivered', 'failed', 'cancelled'],
      default: 'pending',
    },
    paymentStatus: { type: String, enum: ['unpaid', 'paid', 'refund_pending'], default: 'unpaid' },
    tranId: { type: String, required: true, unique: true },
  },
  { timestamps: true, collection: 'orders' }
);

module.exports = mongoose.models.Order || mongoose.model('Order', orderSchema);
