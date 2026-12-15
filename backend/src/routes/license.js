// Organization licence: status / activation (allowed even while the organization has no licence).
const express = require('express');
const router = express.Router();
const license = require('../services/licenseService');
const { protect } = require('../middleware/auth');

// GET /api/license/required  (public)  ->  { required }
router.get('/required', (req, res) => {
  res.json({ success: true, data: { required: license.isRequired() } });
});

// GET /api/license/status  ->  licence of the signed-in user's organization
//   { required, active, orgId, organization, customer, expires, daysLeft, maxUsers, reason }
router.get('/status', protect, async (req, res, next) => {
  try {
    // Super admin doesn't need a license
    if (req.user.role === 'super_admin') {
      return res.json({ success: true, data: { required: false, active: true, superAdmin: true } });
    }
    if (!req.user.tenant) return res.json({ success: true, data: { required: license.isRequired(), active: true, superAdmin: true } });
    const s = await license.getOrgStatus(req.user.tenant, { fresh: req.query.fresh === '1' });
    const { holderId, ...data } = s;
    res.json({ success: true, data: { ...data, canActivate: !data.managed && (['admin', 'super_admin'].includes(req.user.role) || !!req.user.isOwner) } });
  } catch (e) { next(e); }
});

// POST /api/license/activate  { key }  ->  company admin (or super admin viewing the organization)
router.post('/activate', protect, async (req, res, next) => {
  try {
    if (!(['admin', 'super_admin'].includes(req.user.role) || req.user.isOwner)) {
      return res.status(403).json({ success: false, message: 'Only the organization admin can activate the licence.' });
    }
    if (!req.user.tenant) return res.status(400).json({ success: false, message: 'Choose an organization first.' });
    const current = await license.getOrgStatus(req.user.tenant, { fresh: true });
    if (current.managed && req.user.role !== 'super_admin') {
      return res.status(400).json({ success: false, message: 'Your licence period is managed by GrowInch, so a key is not needed. Contact GrowInch to renew or change it.' });
    }
    const r = await license.activateForOrg(req.user.tenant, req.body?.key);
    if (!r.ok) return res.status(400).json({ success: false, message: r.reason });
    const { holderId, ...data } = r.status;
    res.json({ success: true, data, message: `Licence activated for ${data.organization}` });
  } catch (e) { next(e); }
});

module.exports = router;
