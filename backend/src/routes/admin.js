const express = require('express');
const router = express.Router();
const {
  getTenants, createTenant, updateTenantModules, updateTenantStatus, updateSubOrgLimit,
  createSubOrg, getTenantUsers, createTenantUser, updateTenantUser, updateUserLimit, setTenantLicense, updateProductLimit,
  getActivity, setTenantLicenseControl, updateTenantCountry,
} = require('../controllers/adminController');
const { protect, authorize } = require('../middleware/auth');

// Platform owner (GrowInch) only.
router.use(protect);
router.use(authorize('super_admin'));

router.route('/tenants')
  .get(getTenants)
  .post(createTenant);

router.put('/tenants/:id/modules', updateTenantModules);
router.put('/tenants/:id/status', updateTenantStatus);
router.put('/tenants/:id/sub-org-limit', updateSubOrgLimit);
router.put('/tenants/:id/user-limit', updateUserLimit);
router.put('/tenants/:id/product-limit', updateProductLimit);
router.put('/tenants/:id/country', updateTenantCountry);
router.get('/activity', getActivity);
router.route('/tenants/:id/license').post(setTenantLicense).delete(setTenantLicense);
router.route('/tenants/:id/license-control').put(setTenantLicenseControl).delete(setTenantLicenseControl);
router.post('/tenants/:id/sub-orgs', createSubOrg);
router.route('/tenants/:id/users').get(getTenantUsers).post(createTenantUser);
router.put('/users/:userId', updateTenantUser);

module.exports = router;
