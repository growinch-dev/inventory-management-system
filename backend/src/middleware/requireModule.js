const Tenant = require('../models/Tenant');
const { isModuleOn } = require('../config/modules');

/**
 * Blocks a request unless the company has this optional module switched on
 * (set by the GrowInch super admin in Platform → Organizations). Super admins pass.
 */
module.exports = (moduleName, label) => async (req, res, next) => {
  try {
    if (req.user?.role === 'super_admin') return next();
    const tenant = await Tenant.findById(req.user?.tenant).select('modules').lean();
    if (isModuleOn(tenant?.modules, moduleName)) return next();
    return res.status(403).json({
      success: false,
      code: 'MODULE_DISABLED',
      message: `${label} is not enabled for your company. Contact GrowInch to switch it on.`,
    });
  } catch (e) {
    next(e);
  }
};
