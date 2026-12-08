/**
 * Records sign-in / sign-out activity for the super admin's usage log.
 * Never throws: a logging problem must not stop anyone from signing in or out.
 */
const ActivityLog = require('../models/ActivityLog');

const clientIp = (req) => {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return (fwd || req.ip || req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
};

/** "Chrome on Windows", "GrowInch app on Windows", "Safari on iPhone" ... */
const describeDevice = (ua = '') => {
  const app = /Electron|GrowInch/i.test(ua) ? 'GrowInch app'
    : /Edg\//.test(ua) ? 'Edge'
      : /OPR\/|Opera/.test(ua) ? 'Opera'
        : /Firefox\//.test(ua) ? 'Firefox'
          : /Chrome\//.test(ua) ? 'Chrome'
            : /Safari\//.test(ua) ? 'Safari'
              : ua ? 'Browser' : 'Unknown';
  const os = /Windows/.test(ua) ? 'Windows'
    : /Android/.test(ua) ? 'Android'
      : /iPhone|iPad/.test(ua) ? (/iPad/.test(ua) ? 'iPad' : 'iPhone')
        : /Mac OS X/.test(ua) ? 'Mac'
          : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${app} on ${os}` : app;
};

async function logActivity(req, { user, action, reason, email, tenant } = {}) {
  try {
    const ua = String(req.headers['user-agent'] || '').slice(0, 300);
    await ActivityLog.create({
      tenant: tenant !== undefined ? tenant : user?.tenant || null,
      user: user?._id || null,
      name: user?.name,
      email: email || user?.email,
      role: user?.role,
      action,
      reason,
      ip: clientIp(req),
      device: describeDevice(ua),
      userAgent: ua,
    });
  } catch (e) {
    console.error('Activity log:', e.message);
  }
}

module.exports = { logActivity, describeDevice };
