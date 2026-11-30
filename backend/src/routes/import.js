const express = require('express');
const router = express.Router();
const { importRows } = require('../controllers/importController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);
router.post('/:module', authorize('admin', 'manager', 'super_admin'), importRows);

module.exports = router;
