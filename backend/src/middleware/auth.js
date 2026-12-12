const jwt = require('jsonwebtoken');
const mongoose = require('../db');
const User = require('../models/User');
const Tenant = require('../models/Tenant');
const { modulesForRequest, isModuleOn } = require('../config/modules');
const { canUserOpenTenant } = require('../services/orgService');
const licence = require('../services/licenseService');

// Requests an organization without a licence may still make (to activate it / sign out)
const LICENCE_FREE = [/^\/api\/license(\/|$|\?)/, /^\/api\/auth\/(me|logout|updatepassword)(\/|$|\?)/];

// Protect routes
exports.protect = async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized to access this route',
    });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = await User.findById(decoded.id);

    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'User not found',
      });
    }

    if (!req.user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'User account is deactivated',
      });
    }

    // The user's own company (kept even while viewing another one)
    req.homeTenant = req.user.tenant ? String(req.user.tenant) : null;
    const viewId = req.headers['x-tenant-id'];

    // GrowInch super admin "viewing" a company: the app sends X-Tenant-Id and every
    // screen then works on that company's data (in memory only, never saved).
    if (req.user.role === 'super_admin') {
      if (viewId && mongoose.isValidObjectId(viewId) && (await Tenant.exists({ _id: viewId }))) {
        req.user.tenant = viewId;
        req.viewingTenant = true;
      }
      return next();
    }

    // Main-company admin working in one of its sub-organizations
    if (viewId && viewId !== req.homeTenant && mongoose.isValidObjectId(viewId) && (await canUserOpenTenant(req.user, viewId))) {
      req.user.tenant = viewId;
      req.viewingTenant = true;
    }

    // Organization switched off by GrowInch: its users are signed out
    const tenant = req.user.tenant
      ? await Tenant.findById(req.user.tenant).select('modules isActive parentTenant').lean()
      : null;
    const home = req.viewingTenant ? await Tenant.findById(req.homeTenant).select('isActive').lean() : tenant;
    if ((tenant && tenant.isActive === false) || (home && home.isActive === false)) {
      return res.status(401).json({
        success: false,
        code: 'ORG_DISABLED',
        message: 'Your organization has been switched off. Contact GrowInch.',
      });
    }

    // GrowInch licence of this organization (LICENSE_REQUIRED=true)
    // (required everywhere when LICENSE_REQUIRED=true, and for organizations whose licence period GrowInch manages)
    if (req.user.tenant && !LICENCE_FREE.some((re) => re.test(req.originalUrl))) {
      const ls = await licence.getOrgStatus(req.user.tenant);
      if (ls.required && !ls.active) {
        return res.status(403).json({
          success: false,
          code: 'LICENSE_REQUIRED',
          orgId: ls.orgId,
          message: ls.reason || 'A GrowInch licence is required for this organization.',
        });
      }
    }

    // Modules switched off for this company by GrowInch (config/modules.js)
    const guards = modulesForRequest(req.originalUrl, req.method);
    if (guards.length && tenant) {
      if (!guards.some((m) => isModuleOn(tenant?.modules, m.key))) {
        return res.status(403).json({
          success: false,
          code: 'MODULE_DISABLED',
          message: `${guards[0].label} is switched off for your company. Contact GrowInch to switch it on.`,
        });
      }
    }

    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized to access this route',
    });
  }
};

// Role authorization
exports.authorize = (...roles) => {
  return (req, res, next) => {
    // The GrowInch super admin can open everything (reports, settings, users...)
    if (req.user.role === 'super_admin') return next();
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Role ${req.user.role} is not authorized to access this route`,
      });
    }
    next();
  };
};

/**
 * Middleware to ensure the user has an organization assigned.
 * Use this on routes that require a tenant (most data operations).
 * Returns a clear 403 instead of letting validation fail with cryptic errors.
 */
exports.requireTenant = (req, res, next) => {
  // Super admin may not have a tenant (unless viewing one)
  if (req.user.role === 'super_admin') {
    if (!req.user.tenant) {
      return res.status(403).json({
        success: false,
        code: 'NO_ORGANIZATION',
        message: 'Please select an organization to view from the Platform menu.',
      });
    }
    return next();
  }

  // Regular users must have a tenant
  if (!req.user.tenant) {
    return res.status(403).json({
      success: false,
      code: 'NO_ORGANIZATION',
      message: 'Your account is not associated with an organization. Please contact your administrator.',
    });
  }

  next();
};
