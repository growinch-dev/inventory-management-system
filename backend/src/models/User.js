const mongoose = require('../db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const userSchema = new mongoose.Schema({
  // Multi-tenancy
  tenant: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Tenant',
    index: true,
  },
  name: {
    type: String,
    required: [true, 'Please provide a name'],
    trim: true,
    maxlength: [50, 'Name cannot be more than 50 characters'],
  },
  email: {
    type: String,
    required: [true, 'Please provide an email'],
    lowercase: true,
    match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email'],
  },
  phone: {
    type: String,
    trim: true,
  },
  password: {
    type: String,
    required: [true, 'Please provide a password'],
    minlength: [6, 'Password must be at least 6 characters'],
    select: false,
  },
  role: {
    // Built-in: super_admin, admin, manager, staff. Tenants may also define
    // custom roles (see the Role model), whose key is stored here, so this is
    // a free string rather than a fixed enum.
    type: String,
    default: 'staff',
    lowercase: true,
    trim: true,
  },
  permissions: {
    type: [String],
    default: [],
    // Available permissions:
    // dashboard, products, raw-materials, categories, customers, vendors, warehouses,
    // purchase-orders, production, invoices, delivery-challans, pos,
    // movements, transfers, labels, expenses, payments, receipts, reports, settings, users
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  isOwner: {
    type: Boolean,
    default: false,
  },
  lastLogin: {
    type: Date,
  },
  invitedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  inviteToken: String,
  inviteTokenExpire: Date,
  resetPasswordToken: String,
  resetPasswordExpire: Date,
}, {
  timestamps: true,
});

// Compound unique index for email within tenant (allows same email in different tenants)
userSchema.index({ email: 1, tenant: 1 }, { unique: true });

// Hash password before saving
userSchema.pre('save', async function() {
  if (this.isModified('password')) {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
  }
});

// Match password
userSchema.methods.matchPassword = async function(enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

// Generate JWT (includes tenant for multi-tenancy)
userSchema.methods.getSignedJwtToken = function() {
  return jwt.sign(
    {
      id: this._id,
      role: this.role,
      tenant: this.tenant,
    },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRE || '7d',
    }
  );
};

// Respect the licensed number of users (client installations only).
userSchema.pre('validate', async function () {
  if (this.isNew && this.role !== 'super_admin') {
    await require('../services/licenseService').assertUserSlot();
  }
});

module.exports = mongoose.model('User', userSchema);
