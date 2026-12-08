const express = require('express');
const router = express.Router();
const { getTenant, updateTenant, getTenantBySlug, getOrganizations, createOrganization } = require('../controllers/tenantController');
const { protect, authorize } = require('../middleware/auth');

// Public: branding for the per-customer login page (no auth).
router.get('/by-slug/:slug', getTenantBySlug);

router.use(protect);

router.route('/')
  .get(getTenant)
  .put(authorize('admin', 'super_admin'), updateTenant);

router.route('/organizations')
  .get(getOrganizations)
  .post(authorize('admin'), createOrganization);

module.exports = router;
