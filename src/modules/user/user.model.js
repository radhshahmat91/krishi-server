const mongoose = require('mongoose');

/**
 * The `users` collection is owned by BetterAuth (MongoDB adapter, usePlural: true).
 * This Mongoose model maps the same collection so the Express API can read roles,
 * verify operators and update profiles. BetterAuth's own session/account/
 * verification collections are auto-created and are not part of the 5 app collections.
 */
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    image: { type: String, default: '' },
    emailVerified: { type: Boolean, default: false },
    role: { type: String, enum: ['user', 'operator', 'admin'], default: 'user' },
    phone: { type: String, default: '' },
    district: { type: String, default: '' },
    address: { type: String, default: '' },
    farmName: { type: String, default: '' },
    isVerified: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'users', strict: false }
);

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
