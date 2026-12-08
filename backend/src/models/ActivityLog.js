const mongoose = require('../db');

/**
 * Usage log for the GrowInch super admin: sign-ins, sign-outs and failed sign-ins
 * per organization. Entries older than one year are removed automatically.
 */
const activityLogSchema = new mongoose.Schema({
  tenant: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', index: true }, // empty = GrowInch staff
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  name: String,
  email: { type: String, lowercase: true, trim: true },
  role: String,
  action: { type: String, enum: ['login', 'logout', 'login_failed'], required: true },
  reason: String, // why a sign-in failed
  ip: String,
  device: String, // "Chrome on Windows", "GrowInch app on Windows", ...
  userAgent: String,
}, { timestamps: true });

activityLogSchema.index({ createdAt: -1 });
activityLogSchema.index({ tenant: 1, createdAt: -1 });
activityLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 365 * 24 * 60 * 60 });

module.exports = mongoose.model('ActivityLog', activityLogSchema);
