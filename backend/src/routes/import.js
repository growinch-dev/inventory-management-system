const express = require('express');
const router = express.Router();
const { importRows } = require('../controllers/importController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);
const requireModule = require('../middleware/requireModule');
const moduleFor = { warehouses: ['warehouses', 'Warehouses'] };
router.post(
  '/:module',
  authorize('admin', 'manager', 'super_admin'),
  (req, res, next) => (moduleFor[req.params.module] ? requireModule(...moduleFor[req.params.module])(req, res, next) : next()),
  importRows
);

module.exports = router;
