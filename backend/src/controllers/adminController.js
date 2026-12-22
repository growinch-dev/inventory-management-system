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
  'receipts', 'pricing', 'billing', 'limit-demo', 'tenant', 'investments', 'salaries', 'sub-organizations',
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
          active: { $sum: { $cond: [{ $and: [{ $ne: ['$isActive', false] }, { $ne: ['$role', 'super_admin'] }] }, 1, 0] } },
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
      Product.aggregate([{ $group: { _id: '$tenant', count: { $sum: 1 }, limited: { $sum: { $cond: [{ $and: [{ $ne: ['$productType', 'raw_material'] }, { $ne: ['$isActive', false] }] }, 1, 0] } } } }]),
    ]);
    const inv30Map = Object.fromEntries(inv30.map((r) => [String(r._id), r]));
    const productMap = Object.fromEntries(products.map((r) => [String(r._id), r.count]));
    const limitedMap = Object.fromEntries(products.map((r) => [String(r._id), r.limited]));

    // licence of each organization (main company's licence covers its sub-organizations)
    const licence = require('../services/licenseService');
    const licMap = {};
    for (const t of tenants) {
      const s = await licence.getOrgStatus(t._id);
      licMap[String(t._id)] = { required: s.required, active: s.active, orgId: s.orgId, customer: s.customer, starts: s.starts || null, expires: s.expires, daysLeft: s.daysLeft, maxUsers: s.maxUsers, reason: s.reason, managed: !!s.managed, enabled: s.enabled, licenseId: s.licenseId, note: s.note };
    }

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
      parentTenant: t.parentTenant || null,
      parentName: t.parentTenant ? (tenants.find((x) => String(x._id) === String(t.parentTenant))?.name || '') : null,
      subOrgLimit: t.subOrgLimit || 0,
      userLimit: t.userLimit === undefined || t.userLimit === null ? 3 : t.userLimit,
      countryCode: t.countryCode || 'IN',
      countryName: require('../config/countries').countryOf(t.countryCode).name,
      taxSettings: t.taxSettings || null,
      taxSummary: (() => { const k = require('../config/countries').countryOf(t.countryCode, t.taxSettings); return `${k.taxName} ${k.taxRates.join('/')}% · ${k.currency}`; })(),
      licence: licMap[key],
      activeUserCount: u.active || 0,
      productLimit: t.productLimit || 0,
      limitedProductCount: limitedMap[key] || 0,
      subOrgCount: tenants.filter((x) => String(x.parentTenant) === key).length,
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
    const userLimit = req.body.userLimit === undefined || req.body.userLimit === '' ? 3 : Number(req.body.userLimit);
    const { countryOf, isCountry } = require('../config/countries');
    const countryCode = String(req.body.countryCode || 'IN').toUpperCase();
    if (!isCountry(countryCode)) return res.status(400).json({ success: false, message: 'Choose a country from the list' });
    const ctry = countryOf(countryCode);
    const tax = require('../config/countries').sanitizeTaxSettings(req.body.taxSettings, countryCode);
    if (tax.error) return res.status(400).json({ success: false, message: tax.error });
    // optional logo (small image data URL, used on invoices and in the app)
    const logo = typeof req.body.logo === 'string' ? req.body.logo.trim() : '';
    if (logo && (!/^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,/i.test(logo) || logo.length > 700 * 1024)) {
      return res.status(400).json({ success: false, message: 'Logo must be an image (PNG, JPG, WEBP or SVG) under about 500 KB' });
    }
    if (!Number.isInteger(userLimit) || userLimit < 0 || userLimit > 1000) {
      return res.status(400).json({ success: false, message: 'Max logins must be a whole number (0 = no limit)' });
    }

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
    // one email = one login on the whole platform
    const existing = await User.findOne({ email: adminEmail.toLowerCase().trim() });
    if (existing) {
      return res.status(400).json({ success: false, message: 'A login with this email already exists' });
    }

    // Create tenant. (pre-save derives slug from name; we override to the chosen slug after.)
    const tenant = await Tenant.create({
      name: companyName,
      email: adminEmail,
      phone,
      owner: null,
      userLimit,
      productLimit: Number.isInteger(Number(req.body.productLimit)) ? Number(req.body.productLimit) : 0,
      countryCode,
      taxSettings: tax.value,
      address: { country: ctry.name },
      settings: { currency: ctry.currency, ...(logo ? { logo } : {}) },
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

// ---------------------------------------------------------------------------
// Organization control for the GrowInch super admin
// ---------------------------------------------------------------------------
const Role = require('../models/Role');
const { defaultPermissionsForRole } = require('../config/rolePermissions');
const { createSubOrganization, assertUserCapacity } = require('../services/orgService');

// @desc    Licence period managed by GrowInch: switch on / off, start and end date (super admin)
// @route   PUT    /api/admin/tenants/:id/license-control  { enabled, startDate: 'YYYY-MM-DD', endDate: 'YYYY-MM-DD'|null, maxUsers?, note? }
// @route   DELETE /api/admin/tenants/:id/license-control  (back to licence keys)
exports.setTenantLicenseControl = async (req, res, next) => {
  try {
    const licence = require('../services/licenseService');
    if (req.method === 'DELETE') {
      const r = await licence.setControlForOrg(req.params.id, null, req.user.id);
      if (!r.ok) return fail(res, 404, r.reason);
      return res.status(200).json({ success: true, message: 'Licence period removed - licence keys apply again' });
    }
    const { enabled = true, startDate, endDate, maxUsers = 0, note } = req.body || {};
    const DAY = /^\d{4}-\d{2}-\d{2}$/;
    if (!startDate || !DAY.test(startDate)) return fail(res, 400, 'Choose a start date');
    if (endDate && !DAY.test(endDate)) return fail(res, 400, 'End date is not valid');
    if (endDate && endDate < startDate) return fail(res, 400, 'The end date is before the start date');
    const users = Number(maxUsers) || 0;
    if (!Number.isInteger(users) || users < 0) return fail(res, 400, 'Users must be a whole number (0 = no limit)');
    // whole days in Indian time: from 00:00 on the start date to 23:59 on the end date
    const tz = process.env.LICENSE_TZ_OFFSET || '+05:30';
    const control = {
      enabled: enabled !== false && enabled !== 'false',
      startsAt: new Date(`${startDate}T00:00:00${tz}`),
      endsAt: endDate ? new Date(`${endDate}T23:59:59.999${tz}`) : null,
      maxUsers: users,
      note: note ? String(note).slice(0, 200) : undefined,
    };
    const r = await licence.setControlForOrg(req.params.id, control, req.user.id);
    if (!r.ok) return fail(res, 404, r.reason);
    const { holderId, ...data } = r.status;
    const word = !control.enabled ? 'switched off' : data.active ? 'active' : 'saved';
    res.status(200).json({ success: true, data, message: `Licence ${word} for ${data.organization}` });
  } catch (error) {
    next(error);
  }
};

// @desc    Activate / remove the GrowInch licence of an organization (super admin)
// @route   POST   /api/admin/tenants/:id/license   { key }
// @route   DELETE /api/admin/tenants/:id/license
exports.setTenantLicense = async (req, res, next) => {
  try {
    const licence = require('../services/licenseService');
    if (req.method === 'DELETE') {
      await licence.removeForOrg(req.params.id);
      return res.status(200).json({ success: true, message: 'Licence removed' });
    }
    const r = await licence.activateForOrg(req.params.id, req.body?.key);
    if (!r.ok) return fail(res, 400, r.reason);
    const { holderId, ...data } = r.status;
    res.status(200).json({ success: true, data, message: `Licence activated for ${data.organization}` });
  } catch (error) {
    next(error);
  }
};

// @desc    Products an organization may add: 0 = no limit, -1 = not allowed, N = at most N
// @route   PUT /api/admin/tenants/:id/product-limit   { limit: number }
exports.updateProductLimit = async (req, res, next) => {
  try {
    const limit = Number(req.body?.limit);
    if (!Number.isInteger(limit) || limit < -1 || limit > 1000000) return fail(res, 400, 'limit must be -1 (not allowed), 0 (no limit) or a number of products');
    const tenant = await Tenant.findByIdAndUpdate(req.params.id, { $set: { productLimit: limit } }, { new: true }).select('name productLimit');
    if (!tenant) return fail(res, 404, 'Organization not found');
    res.status(200).json({ success: true, data: { id: tenant._id, productLimit: tenant.productLimit } });
  } catch (error) {
    next(error);
  }
};

// @desc    Change the country of an organization (tax system, currency) - its sub-organizations follow
// @route   PUT /api/admin/tenants/:id/country   { countryCode }
exports.updateTenantCountry = async (req, res, next) => {
  try {
    const { countryOf, isCountry } = require('../config/countries');
    const code = String(req.body?.countryCode || '').toUpperCase();
    if (!isCountry(code)) return fail(res, 400, 'Choose a country from the list');
    const c = countryOf(code);
    const set = { countryCode: code, 'settings.currency': c.currency, 'address.country': c.name };
    if (req.body && 'taxSettings' in req.body) {
      const ts = req.body.taxSettings;
      if (ts) {
        const rates = Array.isArray(ts.taxRates) ? ts.taxRates.map(Number) : [];
        if (!rates.length || rates.some((r) => !Number.isFinite(r) || r < 0 || r > 100)) return fail(res, 400, 'Tax rates must be numbers from 0 to 100');
        const def = Number(ts.defaultTaxRate);
        if (!Number.isFinite(def) || !rates.includes(def)) return fail(res, 400, 'The default rate must be one of the tax rates');
        set.taxSettings = { taxName: String(ts.taxName || c.taxName).trim().slice(0, 30), taxIdLabel: String(ts.taxIdLabel || c.taxIdLabel).trim().slice(0, 30), taxRates: [...new Set(rates)].sort((a, b) => a - b), defaultTaxRate: def };
      } else set.taxSettings = null;
    }
    const tenant = await Tenant.findByIdAndUpdate(req.params.id, { $set: set }, { new: true }).select('name countryCode taxSettings');
    if (!tenant) return fail(res, 404, 'Organization not found');
    await Tenant.updateMany({ parentTenant: tenant._id }, { $set: set });
    require('../services/countryService').clearCountryCache();
    const eff = countryOf(code, set.taxSettings === undefined ? tenant.taxSettings : set.taxSettings);
    res.status(200).json({ success: true, data: { id: tenant._id, countryCode: code }, message: `${tenant.name}: ${c.name} · ${eff.taxName} ${eff.taxRates.join('/')}% · ${c.currency}` });
  } catch (error) {
    next(error);
  }
};

// @desc    Usage log: sign-ins, sign-outs, failed sign-ins
// @route   GET /api/admin/activity?tenant=&action=&q=&from=&to=&page=&limit=
//          tenant: organization id, "growinch" (super admins) or empty (all)
exports.getActivity = async (req, res, next) => {
  try {
    const ActivityLog = require('../models/ActivityLog');
    const { tenant, action, q, from, to } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const filter = {};
    if (tenant === 'growinch') filter.tenant = null;
    else if (tenant) {
      // an organization includes its sub-organizations when asked
      const ids = [tenant];
      if (req.query.withSubs === '1') (await Tenant.find({ parentTenant: tenant }).select('_id').lean()).forEach((t) => ids.push(String(t._id)));
      filter.tenant = { $in: ids };
    }
    if (['login', 'logout', 'login_failed'].includes(action)) filter.action = action;
    if (q) {
      const re = new RegExp(String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ email: re }, { name: re }];
    }
    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = new Date(`${from}T00:00:00`);
      if (to) filter.createdAt.$lte = new Date(`${to}T23:59:59.999`);
    }
    const [total, rows] = await Promise.all([
      ActivityLog.countDocuments(filter),
      ActivityLog.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    ]);
    const names = Object.fromEntries(
      (await Tenant.find({ _id: { $in: [...new Set(rows.map((r) => r.tenant).filter(Boolean).map(String))] } }).select('name').lean())
        .map((t) => [String(t._id), t.name])
    );
    res.status(200).json({
      success: true,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      data: rows.map((r) => ({
        id: r._id,
        at: r.createdAt,
        action: r.action,
        reason: r.reason,
        organization: r.tenant ? names[String(r.tenant)] || '(removed)' : 'GrowInch',
        tenant: r.tenant || null,
        name: r.name,
        email: r.email,
        role: r.role,
        device: r.device,
        ip: r.ip,
      })),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    How many logins an organization may have (admin + managers + staff)
// @route   PUT /api/admin/tenants/:id/user-limit   { limit: number }  (0 = no limit)
exports.updateUserLimit = async (req, res, next) => {
  try {
    const limit = Number(req.body?.limit);
    if (!Number.isInteger(limit) || limit < 0 || limit > 1000) return fail(res, 400, 'limit must be a whole number from 0 (no limit) to 1000');
    const tenant = await Tenant.findByIdAndUpdate(req.params.id, { $set: { userLimit: limit } }, { new: true }).select('name userLimit');
    if (!tenant) return fail(res, 404, 'Organization not found');
    res.status(200).json({ success: true, data: { id: tenant._id, userLimit: tenant.userLimit } });
  } catch (error) {
    next(error);
  }
};

const COMPANY_ROLES = ['admin', 'manager', 'staff'];
const fail = (res, status, message) => res.status(status).json({ success: false, message });
const permissionsFor = async (tenant, role) => {
  const doc = await Role.findOne({ tenant, key: role });
  return doc ? doc.permissions : defaultPermissionsForRole(role);
};
const publicUser = (u) => ({
  id: u._id,
  name: u.name,
  email: u.email,
  role: u.role,
  isOwner: !!u.isOwner,
  isActive: u.isActive !== false,
  lastLogin: u.lastLogin || null,
  createdAt: u.createdAt,
});

// @desc    Switch an organization's login on / off (its sub-organizations follow)
// @route   PUT /api/admin/tenants/:id/status   { isActive: bool }
exports.updateTenantStatus = async (req, res, next) => {
  try {
    if (typeof req.body?.isActive !== 'boolean') return fail(res, 400, 'isActive (true/false) is required');
    const tenant = await Tenant.findByIdAndUpdate(req.params.id, { $set: { isActive: req.body.isActive } }, { new: true });
    if (!tenant) return fail(res, 404, 'Organization not found');
    const subs = await Tenant.updateMany({ parentTenant: tenant._id }, { $set: { isActive: req.body.isActive } });
    res.status(200).json({ success: true, data: { id: tenant._id, isActive: tenant.isActive, subsUpdated: subs.modifiedCount || 0 } });
  } catch (error) {
    next(error);
  }
};

// @desc    How many sub-organizations the company's admin may create
// @route   PUT /api/admin/tenants/:id/sub-org-limit   { limit: number }
exports.updateSubOrgLimit = async (req, res, next) => {
  try {
    const limit = Number(req.body?.limit);
    if (!Number.isInteger(limit) || limit < 0 || limit > 50) return fail(res, 400, 'limit must be a whole number from 0 to 50');
    const tenant = await Tenant.findById(req.params.id);
    if (!tenant) return fail(res, 404, 'Organization not found');
    if (tenant.parentTenant) return fail(res, 400, 'A sub-organization cannot have its own sub-organizations');
    tenant.subOrgLimit = limit;
    await tenant.save();
    res.status(200).json({ success: true, data: { id: tenant._id, subOrgLimit: tenant.subOrgLimit } });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a sub-organization for a client (super admin; no limit)
// @route   POST /api/admin/tenants/:id/sub-orgs   { name, phone?, gstNumber?, email? }
exports.createSubOrg = async (req, res, next) => {
  try {
    const sub = await createSubOrganization(req.params.id, { ...req.body, enforceLimit: false });
    res.status(201).json({ success: true, data: { id: sub._id, name: sub.name, slug: sub.slug } });
  } catch (error) {
    if (error.status) return fail(res, error.status, error.message);
    next(error);
  }
};

// @desc    Users of an organization
// @route   GET /api/admin/tenants/:id/users
exports.getTenantUsers = async (req, res, next) => {
  try {
    const users = await User.find({ tenant: req.params.id }).sort({ isOwner: -1, createdAt: 1 }).lean();
    res.status(200).json({ success: true, data: users.map(publicUser) });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a login for an organization
// @route   POST /api/admin/tenants/:id/users   { name, email, password, role }
exports.createTenantUser = async (req, res, next) => {
  try {
    const { name, email, password, role = 'staff' } = req.body || {};
    if (!name || !email || !password) return fail(res, 400, 'Name, email and password are required');
    if (String(password).length < 8) return fail(res, 400, 'Password must be at least 8 characters');
    if (!COMPANY_ROLES.includes(role)) return fail(res, 400, `Role must be one of: ${COMPANY_ROLES.join(', ')}`);
    const tenant = await Tenant.findById(req.params.id);
    if (!tenant) return fail(res, 404, 'Organization not found');
    // one email = one login on the whole platform (the login screen has no company field)
    if (await User.exists({ email: String(email).toLowerCase().trim() })) return fail(res, 400, 'A login with this email already exists');
    await assertUserCapacity(tenant._id);
    const user = await User.create({
      name,
      email,
      password,
      role,
      tenant: tenant._id,
      permissions: await permissionsFor(tenant._id, role),
      isActive: true,
      isOwner: false,
    });
    if (typeof tenant.incrementUsage === 'function') await tenant.incrementUsage('user').catch(() => {});
    res.status(201).json({ success: true, data: publicUser(user) });
  } catch (error) {
    if (error.status) return fail(res, error.status, error.message);
    next(error);
  }
};

// @desc    Change a company login: enable / disable, reset password, role, name
// @route   PUT /api/admin/users/:userId   { isActive?, password?, role?, name? }
exports.updateTenantUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.userId).select('+password');
    if (!user || user.role === 'super_admin') return fail(res, 404, 'User not found');
    const { isActive, password, role, name } = req.body || {};
    if (isActive === true && user.isActive === false) await assertUserCapacity(user.tenant);
    if (typeof isActive === 'boolean') user.isActive = isActive;
    if (name) user.name = name;
    if (role && role !== user.role) {
      if (!COMPANY_ROLES.includes(role)) return fail(res, 400, `Role must be one of: ${COMPANY_ROLES.join(', ')}`);
      if (user.isOwner && role !== 'admin') return fail(res, 400, 'The company owner must stay admin');
      user.role = role;
      user.permissions = await permissionsFor(user.tenant, role);
    }
    if (password) {
      if (String(password).length < 8) return fail(res, 400, 'Password must be at least 8 characters');
      user.password = password; // hashed by the User model
    }
    if (user.isOwner && user.isActive === false) return fail(res, 400, 'The company owner cannot be disabled. Switch off the organization instead.');
    await user.save();
    res.status(200).json({ success: true, data: publicUser(user) });
  } catch (error) {
    if (error.status) return fail(res, error.status, error.message);
    next(error);
  }
};
