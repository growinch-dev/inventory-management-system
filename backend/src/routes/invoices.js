const express = require('express');
const router = express.Router();
const {
  getInvoices,
  getInvoice,
  createInvoice,
  updateInvoice,
  updateInvoiceStatus,
  deleteInvoice,
  getInvoiceStats,
  duplicateInvoice,
  confirmInvoice,
  dispatchInvoice,
  deliverInvoice,
  cancelInvoice,
} = require('../controllers/invoiceController');
const { protect, authorize } = require('../middleware/auth');
const { checkLimit } = require('../middleware/limitEnforcement');

router.use(protect);

router.get('/stats', getInvoiceStats);
// POS / Quick Sale: the whole sale in one step (stock, paid invoice, movements, payment)
router.post('/pos-sale', require('../controllers/posController').posSale);

router.route('/')
  .get(getInvoices)
  .post(checkLimit('invoice'), createInvoice);

router.route('/:id')
  .get(getInvoice)
  .put(updateInvoice)
  .delete(authorize('admin', 'manager'), deleteInvoice);

router.patch('/:id/status', updateInvoiceStatus);
router.patch('/:id/confirm', confirmInvoice);
router.patch('/:id/dispatch', dispatchInvoice);
router.patch('/:id/deliver', deliverInvoice);
router.patch('/:id/cancel', cancelInvoice);
router.post('/:id/duplicate', duplicateInvoice);

module.exports = router;
