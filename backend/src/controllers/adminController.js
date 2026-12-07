const { MODULE_KEYS, resolveModules } = require('../config/modules');
const Tenant = require('../models/Tenant');
const User = require('../models/User');
const Invoice = require('../models/Invoice');
const Product = require('../models/Product');
const StockMovement = require('../models/StockMovement');
const Payment = require('../models/Payment');
const PurchaseOrder = require('../models/PurchaseOrder');
const Production = require('../models/Production');

// Latest createdAt per tenant for a model, as { tenantId: Date }
const latestByTenant = async (Model) => {
  const rows = await Model.aggregate([{ $group: { _id: '$tenant', last: { $max: '$createdAt' } } }]);
  return Object.fromEntries(rows.map((r) => [String(r._id), r.last]));
};

// Slugs that collide with app routes / reserved words — cannot be customer slugs.
const RESERVED_SLUGS = new Set([
  'api', 'admin', 'login', 'register', 'logout', 'auth', 'assets', 'static', 'public',
  'dashboard', 'products', 'invoices', 'customers', 'suppliers', 'vendors',
  'purchase-orders', 'production', 'raw-materials', 'categories', 'users', 'expenses',
  'warehouses', 'transfers', 'movements', 'labels', 'reports', 'settings',
  'notifications', 'tenders', 'demo-issues', 'delivery-challans', 'pos', 'payments',
  'receipts', 'pricing', 'billing', 'limit-demo', 'tenant',
]);

const slugify = (s) =>
  String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// @desc    List all customer organizations (super admin console)
// @route   GET /api/admin/tenants
exports.getTenants = async (req, res, next) => {
  try {
    const tenants = await Tenant.find().sort({ createdAt: -1 }).lean();

    // User counts + most recent login per tenant.
    const counts = await User.aggregate([
      { $sort: { lastLogin: -1 } },
      {
        $group: {
          _id: '$tenant',
          count: { $sum: 1 },
          lastLogin: { $max: '$lastLogin' },
          lastLoginBy: { $first: { $cond: [{ $ifNull: ['$lastLogin', false] }, '$email', null] } },
        },
      },
    ]);
    const countMap = Object.fromEntries(counts.map((c) => [String(c._id), c]));

    // Most recent record created in any main module = "last activity".
    const latest = await Promise.all([Invoice, Product, StockMovement, Payment, PurchaseOrder, Production].map(latestByTenant));

    // Business volume in the last 30 days.
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [inv30, products] = await Promise.all([
      Invoice.aggregate([
        { $match: { createdAt: { $gte: since }, status: { $ne: 'cancelled' } } },
        { $group: { _id: '$tenant', count: { $sum: 1 }, amount: { $sum: '$grandTotal' } } },
      ]),
      Product.aggregate([{ $group: { _id: '$tenant', count: { $sum: 1 } } }]),
    ]);
    const inv30Map = Object.fromEntries(inv30.map((r) => [String(r._id), r]));
    const productMap = Object.fromEntries(products.map((r) => [String(r._id), r.count]));

    const data = tenants.map((t) => {
      const key = String(t._id);
      const u = countMap[key] || {};
      const lastActivity = latest.map((m) => m[key]).filter(Boolean).sort((a, b) => b - a)[0] || null;
      const lastSeen = [u.lastLogin, lastActivity].filter(Boolean).sort((a, b) => b - a)[0];
      const days = lastSeen ? (Date.now() - new Date(lastSeen)) / 86400000 : Infinity;
      return {
      id: t._id,
      name: t.name,
      slug: t.slug,
      email: t.email,
      phone: t.phone,
      isActive: t.isActive,
      createdAt: t.createdAt,
      userCount: u.count || 0,
      subscriptionPlan: t.subscription?.plan,
      modules: resolveModules(t.modules),
      lastLogin: u.lastLogin || null,
      lastLoginBy: u.lastLoginBy || null,
      lastActivity,
      invoicesLast30Days: inv30Map[key]?.count || 0,
      salesLast30Days: Math.round(inv30Map[key]?.amount || 0),
      productCount: productMap[key] || 0,
      // active: seen in last 7 days, idle: 8-30 days, inactive: >30 days or never
      usageStatus: days <= 7 ? 'active' : days <= 30 ? 'idle' : 'inactive',
      };
    });

    res.status(200).json({ success: true, count: data.length, data });
  } catch (error) {
    next(error);
  }
};

// @desc    Onboard a new customer: create org (tenant) + its first admin user
// @route   POST /api/admin/tenants
exports.createTenant = async (req, res, next) => {
  try {
    const { companyName, adminName, adminEmail, adminPassword, phone, slug } = req.body;

    if (!companyName || !adminName || !adminEmail || !adminPassword) {
      return res.status(400).json({
        success: false,
        message: 'companyName, adminName, adminEmail and adminPassword are required',
      });
    }

    // Validate / normalize the requested slug (optional — auto from name otherwise).
    let desiredSlug = slug ? slugify(slug) : slugify(companyName);
    if (!desiredSlug) {
      return res.status(400).json({ success: false, message: 'Could not derive a valid slug' });
    }
    if (RESERVED_SLUGS.has(desiredSlug)) {
      return res.status(400).json({ success: false, message: `"${desiredSlug}" is a reserved word. Choose another slug.` });
    }

    // Ensure slug uniqueness (append -2, -3, ... if taken).
    let uniqueSlug = desiredSlug;
    let n = 1;
    while (await Tenant.findOne({ slug: uniqueSlug })) {
      n += 1;
      uniqueSlug = `${desiredSlug}-${n}`;
    }

    // Prevent duplicate owner email across the platform.
    const existing = await User.findOne({ email: adminEmail.toLowerCase(), isOwner: true });
    if (existing) {
      return res.status(400).json({ success: false, message: 'An owner account with this email already exists' });
    }

    // Create tenant. (pre-save derives slug from name; we override to the chosen slug after.)
    const tenant = await Tenant.create({
      name: companyName,
      email: adminEmail,
      phone,
      owner: null,
    });
    if (tenant.slug !== uniqueSlug) {
      tenant.slug = uniqueSlug; // name not modified now, so pre-save keeps this value
      await tenant.save();
    }

    // Create the org's first admin (owner).
    const admin = await User.create({
      name: adminName,
      email: adminEmail,
      password: adminPassword,
      role: 'admin',
      tenant: tenant._id,
      isOwner: true,
      isActive: true,
    });

    tenant.owner = admin._id;
    await tenant.save();
    if (typeof tenant.incrementUsage === 'function') {
      await tenant.incrementUsage('user');
    }

    const base = process.env.PUBLIC_APP_URL || `${req.protocol}://${req.get('host')}`;
    res.status(201).json({
      success: true,
      data: {
        tenant: { id: tenant._id, name: tenant.name, slug: tenant.slug },
        admin: { name: admin.name, email: admin.email },
        loginUrl: `${base.replace(/\/+$/, '')}/${tenant.slug}`,
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Switch optional modules on/off for a company (super admin)
// @route   PUT /api/admin/tenants/:id/modules   { <moduleKey>: bool, ... }  (keys: config/modules.js)
exports.updateTenantModules = async (req, res, next) => {
  try {
    const set = {};
    for (const key of MODULE_KEYS) {
      if (typeof req.body?.[key] === 'boolean') set[`modules.${key}`] = req.body[key];
    }
    if (!Object.keys(set).length) return res.status(400).json({ success: false, message: 'Nothing to change' });
    const tenant = await Tenant.findByIdAndUpdate(req.params.id, { $set: set }, { new: true }).select('name modules');
    if (!tenant) return res.status(404).json({ success: false, message: 'Organization not found' });
    res.status(200).json({ success: true, data: { id: tenant._id, name: tenant.name, modules: resolveModules(tenant.modules) } });
  } catch (error) {
    next(error);
  }
};
