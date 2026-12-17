const mongoose = require('mongoose');

const batchSchema = new mongoose.Schema(
  {
    cropId: { type: mongoose.Schema.Types.ObjectId, ref: 'Crop', required: true },
    cropName: { type: String, required: true },
    category: { type: String, required: true },
    title: { type: String, required: [true, 'Title is required'], trim: true },
    description: { type: String, default: '' },
    image: { type: String, default: '' },
    district: { type: String, required: true },
    harvestDate: { type: Date, required: true },
    totalKg: { type: Number, required: true, min: [1, 'Total kg must be positive'] },
    availableKg: { type: Number, required: true, min: 0 },
    pricePerKg: { type: Number, required: true, min: [1, 'Price per kg must be positive'] },
    minOrderKg: { type: Number, required: true, min: [1, 'Minimum order must be at least 1 kg'] },
    deliveryCharge: { type: Number, required: true, min: [0, 'Delivery charge cannot be negative'] },
    status: { type: String, enum: ['open', 'dispatched', 'delivered', 'cancelled'], default: 'open' },
    operatorName: { type: String, required: true },
    operatorEmail: { type: String, required: true, lowercase: true, index: true },
    farmName: { type: String, default: '' },
  },
  { timestamps: true, collection: 'batches' }
);

batchSchema.index({ status: 1, harvestDate: 1 });
batchSchema.index({ category: 1, district: 1 });

module.exports = mongoose.models.Batch || mongoose.model('Batch', batchSchema);
