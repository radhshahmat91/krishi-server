const User = require('./user.model');
const AppError = require('../../utils/AppError');

async function updateProfile(email, body) {
  const allowed = ['name', 'image', 'phone', 'district', 'address'];
  const update = {};
  allowed.forEach((key) => { if (body && body[key] !== undefined) update[key] = body[key]; });
  const current = await User.findOne({ email });
  if (!current) throw new AppError(404, 'User not found.');
  if (current.role === 'operator' && body?.farmName !== undefined) update.farmName = body.farmName;
  // Email and role are read-only here on purpose.
  const user = await User.findOneAndUpdate({ email }, update, { returnDocument: 'after', runValidators: true }).lean();
  return user;
}

module.exports = { updateProfile };
