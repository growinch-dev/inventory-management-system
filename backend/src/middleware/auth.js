const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Tenant = require('../models/Tenant');
const { modulesForRequest, isModuleOn } = require('../config/modules');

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

    // GrowInch super admin "viewing" a company: the app sends X-Tenant-Id and every
    // screen then works on that company's data (in memory only, never saved).
    if (req.user.role === 'super_admin') {
      const viewId = req.headers['x-tenant-id'];
      if (viewId && mongoose.isValidObjectId(viewId) && (await Tenant.exists({ _id: viewId }))) {
        req.user.tenant = viewId;
        req.viewingTenant = true;
      }
      return next();
    }

    // Modules switched off for this company by GrowInch (config/modules.js)
    const guards = modulesForRequest(req.originalUrl, req.method);
    if (guards.length && req.user.tenant) {
      const tenant = await Tenant.findById(req.user.tenant).select('modules').lean();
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
