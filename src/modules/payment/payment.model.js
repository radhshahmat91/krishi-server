const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true },
    tranId: { type: String, required: true, index: true },
    valId: { type: String, default: '' },
    amount: { type: Number, required: true },
    currency: { type: String, default: 'BDT' },
    status: { type: String, enum: ['VALID', 'FAILED', 'CANCELLED'], required: true },
    cardType: { type: String, default: '' },
    buyerEmail: { type: String, required: true, lowercase: true, index: true },
    operatorEmail: { type: String, required: true, lowercase: true, index: true },
    cropName: { type: String, default: '' },
    category: { type: String, default: '' },
  },
  { timestamps: true, collection: 'payments' }
);

module.exports = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
