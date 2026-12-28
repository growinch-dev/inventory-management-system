const mongoose = require('../db');
const { settleStock } = require('../utils/stock');

// Highest price / quantity accepted (the product form uses the same limit: frontend/src/constants)
const MAX_AMOUNT = 1000000000;

const productSchema = new mongoose.Schema({
  // Multi-tenancy
  tenant: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Tenant',
    required: true,
    index: true,
  },
  sku: {
    type: String,
    required: [true, 'SKU is required'],
    uppercase: true,
    trim: true,
  },
  name: {
    type: String,
    required: [true, 'Product name is required'],
    trim: true,
    maxlength: [200, 'Name cannot exceed 200 characters'],
  },
  description: {
    type: String,
    maxlength: [2000, 'Description cannot exceed 2000 characters'],
  },
  category: {
    // Optional. A category "value" (slug) from the company's own categories
    // (each organization creates its own on the Categories page).
    type: String,
    trim: true,
    default: '',
  },
  // Product Type (for manufacturing)
  productType: {
    type: String,
    enum: ['finished_good', 'raw_material', 'work_in_progress', 'other'],
    default: 'other',
  },
  // Bottle Size (for water products)
  bottleSize: {
    size: {
      type: Number,  // 250, 500, 1000, 2000, 20000 (in ml)
    },
    unit: {
      type: String,
      enum: ['ml', 'l'],
      default: 'ml',
    },
  },
  brand: {
    type: String,
    trim: true,
    maxlength: [100, 'Brand name cannot exceed 100 characters'],
  },
  manufacturer: {
    name: {
      type: String,
      trim: true,
      maxlength: [200, 'Manufacturer name cannot exceed 200 characters'],
    },
    address: String,
    country: String,
    contact: String,
    website: String,
    licenseNumber: String,  // e.g. FSSAI / BIS licence
  },
  modelNumber: {
    type: String,
    trim: true,
  },
  hsnCode: {
    type: String,
    trim: true,
  },
  unitPrice: {
    type: Number,
    required: [true, 'Unit price is required'],
    min: [0, 'Price cannot be negative'],
    max: [MAX_AMOUNT, 'Unit price cannot exceed 1,000,000,000'],
  },
  costPrice: {
    type: Number,
    min: [0, 'Cost price cannot be negative'],
    max: [MAX_AMOUNT, 'Cost price cannot exceed 1,000,000,000'],
    default: 0,
  },
  quantity: {
    type: Number,
    required: true,
    min: [0, 'Quantity cannot be negative'],
    max: [MAX_AMOUNT, 'Quantity cannot exceed 1,000,000,000'],
    default: 0,
  },
  reorderLevel: {
    type: Number,
    default: 10,
    min: [0, 'Reorder level cannot be negative'],
    max: [MAX_AMOUNT, 'Reorder level cannot exceed 1,000,000,000'],
  },
  unit: {
    type: String,
    default: 'PCS',
    enum: ['PCS', 'SET', 'BOX', 'CARTON', 'CRATE', 'PAIR', 'KG', 'MTR', 'LTR', 'ROLL', 'BAG'],
  },
  images: [{
    type: String,
  }],
  qrCode: {
    type: String,
  },
  barcode: {
    type: String,
    trim: true,
    sparse: true,
    index: true,
  },
  serialNumber: {
    type: String,
    trim: true,
    sparse: true,
  },
  batchNumber: {
    type: String,
  },
  lotNumber: {
    type: String,
    trim: true,
  },
  manufacturingDate: {
    type: Date,
  },
  expiryDate: {
    type: Date,
  },
  countryOfOrigin: {
    type: String,
    trim: true,
  },
  location: {
    warehouse: { type: String, default: 'Main' },
    zone: { type: String },
    shelf: { type: String },
    rack: { type: String },
    bin: { type: String },
  },
  warehouseRef: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Warehouse',
  },
  // The part of the quantity that transfers put in other warehouses (see utils/stock.js)
  warehouseStock: [{
    warehouse: { type: mongoose.Schema.Types.ObjectId, ref: 'Warehouse' },
    quantity: { type: Number, default: 0 },
  }],
  taxRate: {
    type: Number,
    default: 18, // GST percentage
    min: [0, 'Tax rate cannot be negative'],
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
}, {
  timestamps: true,
});

// Compound unique index for SKU within tenant
productSchema.index({ sku: 1, tenant: 1 }, { unique: true });

// Index for search
productSchema.index({ name: 'text', description: 'text', sku: 'text' });

// Virtual for low stock check
productSchema.virtual('isLowStock').get(function() {
  return this.quantity <= this.reorderLevel;
});

// Make a SKU when none is given (before validation, so "SKU is required" never fires for a blank one).
// Prefix from the product name (any language falls back to "PRD"), number unique within the organization.
productSchema.pre('validate', async function() {
  if (this.isModified('quantity')) settleStock(this);

  if (typeof this.sku === 'string') this.sku = this.sku.trim();
  if (this.sku) return;
  const prefix = (String(this.name || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'PRD').padEnd(3, 'X');
  let n = (await this.constructor.countDocuments({ tenant: this.tenant })) + 1;
  for (let tries = 0; tries < 50; tries++, n++) {
    const sku = `${prefix}-${String(n).padStart(5, '0')}`;
    if (!(await this.constructor.exists({ tenant: this.tenant, sku }))) { this.sku = sku; return; }
  }
  this.sku = `${prefix}-${Date.now().toString(36).toUpperCase()}`;
});

module.exports = mongoose.model('Product', productSchema);
