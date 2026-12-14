const Tenant = require('../models/Tenant');

// Max logo size as a base64 data URL (~700KB encoded ≈ ~500KB image).
const MAX_LOGO_CHARS = 700 * 1024;

// @desc    Public org branding by slug (for the branded login page)
// @route   GET /api/tenant/by-slug/:slug   (no auth)
exports.getTenantBySlug = async (req, res, next) => {
  try {
    // Normalize slug to lowercase for case-insensitive matching
    const slugParam = (req.params.slug || '').toLowerCase().trim();
    const tenant = await Tenant.findOne({ slug: slugParam, isActive: true })
      .select('name slug settings.logo settings.primaryColor');
    if (!tenant) {
      return res.status(404).json({ success: false, message: 'Organization not found' });
    }
    res.status(200).json({
      success: true,
      data: {
        name: tenant.name,
        slug: tenant.slug,
        logo: tenant.settings?.logo || '',
        primaryColor: tenant.settings?.primaryColor || '',
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get current tenant (organization) profile + settings
// @route   GET /api/tenant
exports.getTenant = async (req, res, next) => {
  try {
    if (!req.user.tenant) {
      return res.status(404).json({ success: false, message: 'No organization linked to this account' });
    }
    const tenant = await Tenant.findById(req.user.tenant);
    if (!tenant) {
      return res.status(404).json({ success: false, message: 'Organization not found' });
    }
    res.status(200).json({ success: true, data: tenant });
  } catch (error) {
    next(error);
  }
};

// @desc    Update tenant profile + settings (name, contact, logo, branding)
// @route   PUT /api/tenant
exports.updateTenant = async (req, res, next) => {
  try {
    const tenant = await Tenant.findById(req.user.tenant);
    if (!tenant) {
      return res.status(404).json({ success: false, message: 'Organization not found' });
    }

    const { name, email, phone, address, gstNumber, panNumber, settings, bankDetails } = req.body;

    if (name !== undefined) tenant.name = name;
    if (email !== undefined) tenant.email = email;
    if (phone !== undefined) tenant.phone = phone;
    if (gstNumber !== undefined) tenant.gstNumber = gstNumber;
    if (panNumber !== undefined) tenant.panNumber = panNumber;
    if (address !== undefined) tenant.address = { ...tenant.address?.toObject?.(), ...address };
    if (bankDetails && typeof bankDetails === 'object') {
      const keys = ['bankName', 'accountName', 'accountNumber', 'ifscCode', 'branch', 'upiId'];
      const current = tenant.bankDetails?.toObject?.() || {};
      for (const k of keys) if (bankDetails[k] !== undefined) current[k] = String(bankDetails[k]).trim();
      tenant.bankDetails = current;
    }

    if (settings && typeof settings === 'object') {
      // Validate logo (base64 data URL) size.
      if (typeof settings.logo === 'string' && settings.logo.length > MAX_LOGO_CHARS) {
        return res.status(400).json({
          success: false,
          message: 'Logo is too large. Please use an image under ~500 KB.',
        });
      }
      const allowed = ['logo', 'primaryColor', 'invoicePrefix', 'purchaseOrderPrefix', 'currency', 'dateFormat', 'timezone', 'language'];
      for (const key of allowed) {
        if (settings[key] !== undefined) tenant.settings[key] = settings[key];
      }
    }

    await tenant.save();
    res.status(200).json({ success: true, data: tenant });
  } catch (error) {
    next(error);
  }
};

// ---------------------------------------------------------------------------
// Sub-organizations (separate businesses of the same client)
// ---------------------------------------------------------------------------
const { createSubOrganization, listFamily } = require('../services/orgService');

const isCompanyAdmin = (user) => user.role === 'admin' || user.isOwner || user.role === 'super_admin';

// @desc    Main company + its sub-organizations (for the "Viewing" box and the Sub-organizations page)
// @route   GET /api/tenant/organizations
exports.getOrganizations = async (req, res, next) => {
  try {
    const homeId = req.homeTenant || req.user.tenant;
    if (!homeId) return res.status(200).json({ success: true, data: { main: null, subs: [], limit: 0, canCreate: false } });
    const home = await Tenant.findById(homeId).select('parentTenant').lean();
    const family = await listFamily(home?.parentTenant || homeId);
    if (!family) return res.status(404).json({ success: false, message: 'Organization not found' });
    const isMainAdmin = isCompanyAdmin(req.user) && !home?.parentTenant;
    res.status(200).json({
      success: true,
      data: {
        main: { id: family.main._id, name: family.main.name, isActive: family.main.isActive },
        // only the main company's admin sees / switches to the sub-organizations
        subs: isMainAdmin ? family.subs.map((s) => ({ id: s._id, ...s, _id: undefined })) : [],
        limit: family.main.subOrgLimit || 0,
        canCreate: isMainAdmin && family.subs.length < (family.main.subOrgLimit || 0),
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a sub-organization (main company admin, within the GrowInch limit)
// @route   POST /api/tenant/organizations   { name, phone?, gstNumber?, email?, address? }
exports.createOrganization = async (req, res, next) => {
  try {
    if (!isCompanyAdmin(req.user)) {
      return res.status(403).json({ success: false, message: 'Only the company admin can create sub-organizations' });
    }
    const homeId = req.homeTenant || req.user.tenant;
    const sub = await createSubOrganization(homeId, { ...req.body, enforceLimit: req.user.role !== 'super_admin' });
    res.status(201).json({ success: true, data: { id: sub._id, name: sub.name, slug: sub.slug } });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ success: false, code: error.code, message: error.message });
    next(error);
  }
};
