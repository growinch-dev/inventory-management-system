// Licence status/activation. Open before login (the login screen needs it).
const express = require('express');
const router = express.Router();
const license = require('../services/licenseService');

// GET /api/license/status  →  { active, required, customer, expires, daysLeft, maxUsers, machineId, reason }
router.get('/status', async (req, res, next) => {
  try {
    res.json({ success: true, data: await license.getStatus({ fresh: req.query.fresh === '1' }) });
  } catch (e) { next(e); }
});

// POST /api/license/activate  { key }
router.post('/activate', async (req, res, next) => {
  try {
    const r = await license.activate(req.body?.key);
    if (!r.ok) return res.status(400).json({ success: false, message: r.reason });
    res.json({ success: true, data: r.status, message: `Licensed to ${r.status.customer}` });
  } catch (e) { next(e); }
});

module.exports = router;
