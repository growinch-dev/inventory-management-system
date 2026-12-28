/**
 * Bulk import from the Excel/CSV templates (POST /api/import/:module).
 *
 * The browser parses the file and sends { rows: [{ <column key>: value }] }.
 * Each row is validated and saved on its own, so one bad row never blocks the
 * others. Rows that match an existing record (same SKU / code / name) update it
 * instead of creating a duplicate. The response lists every failed row with
 * its spreadsheet row number and the reason.
 */
const Product = require('../models/Product');
const Category = require('../models/Category');
const Customer = require('../models/Customer');
const Supplier = require('../models/Supplier');
const Warehouse = require('../models/Warehouse');
const Expense = require('../models/Expense');
const Investment = require('../models/Investment');
const SalaryPayment = require('../models/SalaryPayment');
const StockMovement = require('../models/StockMovement');
const Tenant = require('../models/Tenant');
const { escapeRegex } = require('../utils/search');

const MAX_ROWS = 2000;

// ---------- value helpers -------------------------------------------------
class RowError extends Error {}
const fail = (msg) => { throw new RowError(msg); };

const str = (v) => (v === undefined || v === null ? '' : String(v).trim());
const required = (row, key, label) => {
  const v = str(row[key]);
  if (!v) fail(`${label} is required`);
  return v;
};
const num = (v, label, { min = 0, allowEmpty = true } = {}) => {
  if (str(v) === '') { if (allowEmpty) return undefined; fail(`${label} is required`); }
  // a real number is used as it is (1e+30 must not lose its "e+" and turn into 130)
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^0-9.\-]/g, ''));
  if (Number.isNaN(n)) fail(`${label} must be a number (got "${v}")`);
  if (n < min) fail(`${label} cannot be less than ${min}`);
  return n;
};
// Accepts Excel dates, ISO "2026-11-30", "30/11/2026" or "30-11-2026".
const date = (v, label, { allowEmpty = false } = {}) => {
  if (str(v) === '') { if (allowEmpty) return undefined; fail(`${label} is required`); }
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v;
  const s = str(v);
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) {
    const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    if (!Number.isNaN(d.getTime())) return d;
  }
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  fail(`${label} must be a date like 30/11/2026 (got "${s}")`);
};
// Map a human label ("Bank Transfer") or value ("bank_transfer") to an enum value.
const pick = (v, options, label, fallback) => {
  const s = str(v);
  if (!s) return fallback;
  const norm = (x) => String(x).toLowerCase().replace(/[^a-z0-9]/g, '');
  const hit = options.find((o) => norm(o.value) === norm(s) || norm(o.label) === norm(s));
  if (!hit) fail(`${label} "${s}" is not valid. Use one of: ${options.map((o) => o.label).join(', ')}`);
  return hit.value;
};
const opts = (pairs) => pairs.map(([value, label]) => ({ value, label: label || value }));
const toValue = (name) => name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const address = (row) => ({
  street: str(row.address) || undefined,
  city: str(row.city) || undefined,
  state: str(row.state) || undefined,
  pincode: str(row.pincode) || undefined,
  country: 'India',
});
const byNameCI = (name) => ({ $regex: `^${escapeRegex(name)}$`, $options: 'i' });

const UNITS = opts(['PCS', 'SET', 'BOX', 'CARTON', 'CRATE', 'PAIR', 'KG', 'MTR', 'LTR', 'ROLL', 'BAG'].map((u) => [u]));
const PAY_MODES = opts([['cash', 'Cash'], ['bank_transfer', 'Bank Transfer'], ['upi', 'UPI'], ['cheque', 'Cheque'], ['card', 'Card']]);

// ---------- module definitions --------------------------------------------
// save(row, ctx) returns 'created' | 'updated' or throws RowError.

// Shared by Products and Raw Materials.
const saveProduct = (productType) => async (row, ctx) => {
  const name = required(row, 'name', 'Name');
  const sku = required(row, 'sku', 'SKU').toUpperCase();
  const categoryName = str(row.category); // optional, like on the product form
  const isRaw = productType === 'raw_material';
  const cost = num(row.costPrice, 'Cost price');
  const price = isRaw ? (num(row.unitPrice, 'Price') ?? cost) : num(row.unitPrice, 'Selling price', { allowEmpty: false });
  if (price === undefined) fail('Cost price is required');

  // Find or create the category for this organization (when one is given).
  const value = categoryName ? toValue(categoryName) : null;
  let cat = categoryName ? await Category.findOne({ tenant: ctx.tenant, $or: [{ value }, { name: byNameCI(categoryName) }] }) : null;
  if (categoryName && !cat) {
    cat = await Category.create({ tenant: ctx.tenant, name: categoryName, value, type: productType, isActive: true });
    ctx.extra.categoriesCreated = (ctx.extra.categoriesCreated || 0) + 1;
  }

  let warehouseRef;
  let warehouseName = 'Main';
  if (str(row.warehouse)) {
    const wh = await Warehouse.findOne({ tenant: ctx.tenant, $or: [{ name: byNameCI(str(row.warehouse)) }, { code: str(row.warehouse).toUpperCase() }] });
    if (!wh) fail(`Warehouse "${row.warehouse}" not found. Add it in Warehouses first or leave this empty`);
    warehouseRef = wh._id;
    warehouseName = wh.name;
  }

  const stock = num(row.quantity, isRaw ? 'Current stock' : 'Opening stock');
  const data = {
    name, category: cat ? cat.value : undefined, productType,
    unit: pick(row.unit, UNITS, 'Unit', 'PCS'),
    unitPrice: price,
    costPrice: cost ?? 0,
    reorderLevel: num(row.reorderLevel, isRaw ? 'Minimum stock' : 'Reorder level'),
    hsnCode: str(row.hsnCode) || undefined,
    taxRate: num(row.taxRate, 'Tax %') ?? ctx.country?.defaultTaxRate,
    brand: str(row.brand) || undefined,
    description: str(row.description) || undefined,
    bottleSize: num(row.bottleSize, 'Bottle size') ? { size: num(row.bottleSize, 'Bottle size'), unit: 'ml' } : undefined,
    ...(warehouseRef ? { warehouseRef, location: { warehouse: warehouseName } } : {}),
  };
  Object.keys(data).forEach((k) => data[k] === undefined && delete data[k]);

  const existing = await Product.findOne({ tenant: ctx.tenant, sku });
  const record = async (doc, prev, next, reason) => {
    if (next === prev) return;
    await StockMovement.create({
      tenant: ctx.tenant, product: doc._id, type: next > prev ? 'in' : 'out', quantity: Math.abs(next - prev),
      previousQuantity: prev, newQuantity: next, reason, referenceType: 'manual',
      warehouse: doc.location?.warehouse || 'Main', warehouseRef: doc.warehouseRef,
      notes: reason === 'initial' ? 'Opening stock (Excel import)' : 'Stock updated via Excel import', performedBy: ctx.user,
    });
  };
  if (existing) {
    const prev = existing.quantity;
    Object.assign(existing, data);
    if (stock !== undefined) existing.quantity = stock;
    await existing.save();
    if (stock !== undefined) await record(existing, prev, stock, 'adjustment');
    return 'updated';
  }
  await require('../services/orgService').assertProductCapacity(ctx.tenant, productType); // limit set by GrowInch
  const doc = await Product.create({ ...data, sku, quantity: stock ?? 0, tenant: ctx.tenant, createdBy: ctx.user, isActive: true });
  if (stock) await record(doc, 0, stock, 'initial');
  return 'created';
};

const CUSTOMER_TYPES = opts([['retailer', 'Retailer'], ['distributor', 'Distributor'], ['hotel_restaurant', 'Hotel / Restaurant'], ['corporate', 'Corporate'], ['government', 'Government'], ['event', 'Event'], ['individual', 'Individual']]);
const saveCustomer = (defaultType, note) => async (row, ctx) => {
  const name = required(row, 'name', 'Name');
  const data = {
    name,
    customerType: pick(row.customerType, CUSTOMER_TYPES, 'Customer type', defaultType),
    phone: str(row.phone) || undefined,
    email: str(row.email).toLowerCase() || undefined,
    gstNumber: str(row.gstNumber).toUpperCase() || undefined,
    panNumber: str(row.panNumber).toUpperCase() || undefined,
    billingAddress: address(row),
    shippingAddress: address(row),
    creditLimit: num(row.creditLimit, 'Credit limit'),
    outstandingBalance: num(row.outstandingBalance, 'Opening balance'),
    notes: str(row.notes) || note,
  };
  if (data.email && !/^\S+@\S+\.\S+$/.test(data.email)) fail(`Email "${data.email}" is not valid`);
  Object.keys(data).forEach((k) => data[k] === undefined && delete data[k]);
  const existing = await Customer.findOne({ tenant: ctx.tenant, name: byNameCI(name), isActive: true });
  if (existing) { Object.assign(existing, data); await existing.save(); return 'updated'; }
  await Customer.create({ ...data, tenant: ctx.tenant, createdBy: ctx.user, isActive: true });
  return 'created';
};

const MODULES = {
  products: { save: saveProduct('finished_good'), usage: 'product' },
  'raw-materials': { save: saveProduct('raw_material'), usage: 'product' },

  categories: {
    save: async (row, ctx) => {
      const name = required(row, 'name', 'Name');
      const value = str(row.code) ? toValue(str(row.code)) : toValue(name);
      const type = pick(row.type, opts([['finished_good', 'Finished Good'], ['raw_material', 'Raw Material'], ['work_in_progress', 'Work in Progress'], ['other', 'Other']]), 'Type', 'other');
      const existing = await Category.findOne({ tenant: ctx.tenant, value });
      if (existing) {
        Object.assign(existing, { name, type, description: str(row.description) || existing.description });
        await existing.save();
        return 'updated';
      }
      await Category.create({ tenant: ctx.tenant, name, value, type, description: str(row.description) || undefined, isActive: true });
      return 'created';
    },
  },

  customers: { save: saveCustomer('retailer'), usage: 'customer' },
  vendors: { save: saveCustomer('corporate', 'Vendor (raw material supplier).'), usage: 'customer' },

  suppliers: {
    usage: 'supplier',
    save: async (row, ctx) => {
      const name = required(row, 'name', 'Name');
      const email = str(row.email).toLowerCase();
      if (email && !/^\S+@\S+\.\S+$/.test(email)) fail(`Email "${email}" is not valid`);
      const data = {
        name,
        contactPerson: str(row.contactPerson) || undefined,
        phone: str(row.phone) || undefined,
        email: email || undefined,
        gstNumber: str(row.gstNumber).toUpperCase() || undefined,
        panNumber: str(row.panNumber).toUpperCase() || undefined,
        address: address(row),
        paymentTerms: str(row.paymentTerms) || undefined,
        bankDetails: { bankName: str(row.bankName) || undefined, accountNumber: str(row.accountNumber) || undefined, ifscCode: str(row.ifscCode).toUpperCase() || undefined },
        notes: str(row.notes) || undefined,
      };
      Object.keys(data).forEach((k) => data[k] === undefined && delete data[k]);
      const existing = await Supplier.findOne({ tenant: ctx.tenant, name: byNameCI(name) });
      if (existing) { Object.assign(existing, data); await existing.save(); return 'updated'; }
      await Supplier.create({ ...data, tenant: ctx.tenant, createdBy: ctx.user, isActive: true });
      return 'created';
    },
  },

  warehouses: {
    usage: 'warehouse',
    save: async (row, ctx) => {
      const code = required(row, 'code', 'Code').toUpperCase();
      if (code.length > 10) fail('Code cannot be longer than 10 characters');
      const data = {
        name: required(row, 'name', 'Name'),
        type: pick(row.type, opts([['main', 'Main'], ['distribution', 'Distribution'], ['regional', 'Regional'], ['returns', 'Returns'], ['quarantine', 'Quarantine']]), 'Type', 'distribution'),
        address: { street: str(row.address) || undefined, city: required(row, 'city', 'City'), state: required(row, 'state', 'State'), pincode: str(row.pincode) || undefined, country: (await require('../services/countryService').countryForTenant(ctx.tenant)).name },
        contactPerson: { name: str(row.contactName) || undefined, phone: str(row.contactPhone) || undefined },
        capacity: { maxItems: num(row.capacity, 'Capacity') ?? 10000 },
      };
      const existing = await Warehouse.findOne({ tenant: ctx.tenant, code });
      if (existing) { Object.assign(existing, data); await existing.save(); return 'updated'; }
      await Warehouse.create({ ...data, code, tenant: ctx.tenant, createdBy: ctx.user });
      return 'created';
    },
  },

  expenses: {
    save: async (row, ctx) => {
      const amount = num(row.amount, 'Amount', { allowEmpty: false });
      await Expense.create({
        tenant: ctx.tenant, createdBy: ctx.user,
        expenseDate: date(row.date, 'Date'),
        category: pick(row.category, opts([['salary', 'Salary & Wages'], ['electricity', 'Electricity'], ['rent', 'Rent'], ['maintenance', 'Maintenance & Repairs'], ['transport', 'Transport & Fuel'], ['packaging', 'Packaging Materials'], ['marketing', 'Marketing & Advertising'], ['office', 'Office Expenses'], ['communication', 'Phone & Internet'], ['insurance', 'Insurance'], ['taxes', 'Taxes'], ['professional', 'Professional Fees'], ['misc', 'Miscellaneous']]), 'Category', 'misc'),
        description: required(row, 'description', 'Description'),
        amount, totalAmount: amount,
        vendor: str(row.vendor) || 'Not specified',
        paymentMode: pick(row.paymentMode, opts([['cash', 'Cash'], ['bank_transfer', 'Bank Transfer'], ['online', 'Online Payment'], ['upi', 'UPI'], ['cheque', 'Cheque'], ['card', 'Card'], ['petty_cash', 'Petty Cash']]), 'Payment mode', 'cash'),
        paymentStatus: 'paid', paidAmount: amount,
        billNumber: str(row.billNumber) || undefined,
        notes: str(row.notes) || undefined,
      });
      return 'created';
    },
  },

  investments: {
    save: async (row, ctx) => {
      await Investment.create({
        tenant: ctx.tenant, createdBy: ctx.user,
        date: date(row.date, 'Date'),
        investorName: required(row, 'investorName', 'Investor name'),
        type: pick(row.type, opts([['capital', 'Capital'], ['owner_contribution', 'Owner Contribution'], ['loan', 'Loan'], ['other', 'Other']]), 'Type', 'capital'),
        amount: num(row.amount, 'Amount', { allowEmpty: false }),
        mode: pick(row.mode, PAY_MODES, 'Payment mode', 'bank_transfer'),
        reference: str(row.reference) || undefined,
        notes: str(row.notes) || undefined,
      });
      return 'created';
    },
  },

  salaries: {
    save: async (row, ctx) => {
      const monthRaw = row.month instanceof Date ? row.month.toISOString().slice(0, 7) : required(row, 'month', 'Month');
      const m = String(monthRaw).match(/^(\d{4})-(\d{1,2})$/) || String(monthRaw).match(/^(\d{1,2})[/-](\d{4})$/);
      if (!m) fail(`Month must look like 2026-11 (got "${monthRaw}")`);
      const month = m[1].length === 4 ? `${m[1]}-${m[2].padStart(2, '0')}` : `${m[2]}-${m[1].padStart(2, '0')}`;
      await SalaryPayment.create({
        tenant: ctx.tenant, createdBy: ctx.user,
        date: date(row.date, 'Payment date'),
        employeeName: required(row, 'employeeName', 'Employee name'),
        designation: str(row.designation) || undefined,
        month,
        amount: num(row.amount, 'Amount', { allowEmpty: false }),
        mode: pick(row.mode, PAY_MODES, 'Payment mode', 'bank_transfer'),
        reference: str(row.reference) || undefined,
        notes: str(row.notes) || undefined,
      });
      return 'created';
    },
  },
};

// @desc    Import rows for a module   @route POST /api/import/:module
exports.importRows = async (req, res, next) => {
  try {
    const mod = MODULES[req.params.module];
    if (!mod) return res.status(404).json({ success: false, message: `Import is not available for "${req.params.module}"` });

    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    if (rows.length === 0) return res.status(400).json({ success: false, message: 'The file has no data rows' });
    if (rows.length > MAX_ROWS) return res.status(400).json({ success: false, message: `Please import at most ${MAX_ROWS} rows at a time` });

    const ctx = { tenant: req.user.tenant, user: req.user._id || req.user.id, extra: {}, country: await require('../services/countryService').countryForTenant(req.user.tenant) };
    const result = { created: 0, updated: 0, failed: [] };

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] || {};
      const rowNumber = Number(row.__row) || i + 2; // spreadsheet row (row 1 = headers)
      try {
        const outcome = await mod.save(row, ctx);
        result[outcome] += 1;
      } catch (err) {
        let message = err instanceof RowError ? err.message : err.message || 'Could not save this row';
        if (err.name === 'ValidationError') message = Object.values(err.errors).map((e) => e.message).join('; ');
        if (err.code === 11000) message = 'A record with the same code already exists';
        result.failed.push({ row: rowNumber, message });
      }
    }

    // Keep plan usage counters accurate.
    if (mod.usage && result.created > 0) {
      const tenant = await Tenant.findById(req.user.tenant);
      if (tenant) await tenant.incrementUsage(mod.usage, result.created);
    }

    res.status(200).json({ success: true, data: { ...result, ...ctx.extra, total: rows.length } });
  } catch (error) {
    next(error);
  }
};
