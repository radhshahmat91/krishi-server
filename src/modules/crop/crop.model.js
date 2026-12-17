const mongoose = require('mongoose');

const CATEGORIES = ['Fruit', 'Vegetable', 'Rice & Grain', 'Fish', 'Honey & Dairy', 'Spice'];

const cropSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Crop name is required'], unique: true, trim: true },
    category: { type: String, required: true, enum: CATEGORIES },
    image: { type: String, default: '' },
    season: { type: String, default: '' },
    description: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'crops' }
);

module.exports = mongoose.models.Crop || mongoose.model('Crop', cropSchema);
module.exports.CATEGORIES = CATEGORIES;
