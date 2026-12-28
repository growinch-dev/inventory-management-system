/**
 * POS / Quick Sale: one request does the whole sale.
 *   1. checks every item (product of this organization, not a raw material, enough stock)
 *   2. takes the stock out (atomic per product, so two counters cannot oversell)
 *   3. saves the invoice as paid (GST on the price after discount; 0% GST stays 0%)
 *   4. records the stock movements and the payment received
 * If anything fails before the invoice is saved, the stock is put back - nothing is left half-done.
 */
const Invoice = require('../models/Invoice');
const Product = require('../models/Product');
const StockMovement = require('../models/StockMovement');
const Payment = require('../models/Payment');
const numberToWords = require('../utils/numberToWords');
const { countryForTenant } = require('../services/countryService');
const { changeStock } = require('../services/stockService');
const { round, documentTotals, taxBreakdown } = require('../utils/amounts');
const { isValidObjectId } = require('../db');

const METHODS = ['cash', 'upi', 'bank_transfer', 'cheque', 'credit'];
const fail = (res, status, message) => res.status(status).json({ success: false, message });

// @desc    Complete a POS sale
// @route   POST /api/invoices/pos-sale
//          { items: [{ product, quantity, rate?, taxRate? }], customer: { name, phone, email, gstNumber },
//            customerId?, discountType: 'percentage'|'fixed', discountValue, paymentMethod, paymentReference, amountReceived }
exports.posSale = async (req, res, next) => {
  const tenant = req.user.tenant;
  const taken = []; // [{ id, qty }] stock already taken out (put back on failure)
  const putBack = async () => {
    for (const t of taken) await changeStock({ tenant, product: t.id, quantity: t.qty }).catch(() => {});
  };
  try {
    const body = req.body || {};
    const paymentMethod = body.paymentMethod || 'cash';
    if (!METHODS.includes(paymentMethod)) return fail(res, 400, 'Choose a valid payment method');
    if (!Array.isArray(body.items) || body.items.length === 0) return fail(res, 400, 'The cart is empty');

    // same product twice in the cart -> one line
    const wanted = new Map();
    for (const it of body.items) {
      const id = String(it.product?._id || it.product || '');
      const qty = Number(it.quantity);
      if (!isValidObjectId(id)) return fail(res, 400, 'A cart item has no product');
      if (!Number.isInteger(qty) || qty < 1) return fail(res, 400, 'Quantities must be whole numbers above 0');
      const prev = wanted.get(id);
      wanted.set(id, { ...it, quantity: (prev?.quantity || 0) + qty });
    }

    // 1. check every item
    const lines = [];
    for (const [id, it] of wanted) {
      const product = await Product.findOne({ _id: id, tenant, isActive: { $ne: false } });
      if (!product) return fail(res, 404, 'A product in the cart no longer exists');
      if (product.productType === 'raw_material') return fail(res, 400, `${product.name} is a raw material and cannot be sold at POS`);
      if ((product.quantity || 0) < it.quantity) {
        return fail(res, 400, `Insufficient stock for ${product.name}. Available: ${product.quantity || 0}, in cart: ${it.quantity}`);
      }
      const rate = it.rate !== undefined && it.rate !== null && it.rate !== '' ? Number(it.rate) : Number(product.unitPrice || 0);
      const taxRate = it.taxRate !== undefined && it.taxRate !== null && it.taxRate !== '' ? Number(it.taxRate) : Number(product.taxRate ?? 0);
      if (!Number.isFinite(rate) || rate < 0) return fail(res, 400, `Invalid price for ${product.name}`);
      if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) return fail(res, 400, `Invalid GST for ${product.name}`);
      lines.push({ product, qty: it.quantity, rate, taxRate, description: it.description });
    }

    // amounts: discount first, then GST on the discounted value
    const country = await countryForTenant(tenant);
    const decimals = country.decimals ?? 2;
    const dv = Math.max(0, Number(body.discountValue) || 0);
    const discountType = body.discountType === 'fixed' ? 'fixed' : 'percentage';
    const { items: amounts, subtotal, discountAmount, totalTax, grandTotal } = documentTotals(
      lines.map((l) => ({ quantity: l.qty, rate: l.rate, taxRate: l.taxRate })), { discountType, discountValue: dv }, decimals
    );
    const items = lines.map((l, i) => ({
      product: l.product._id,
      productName: l.product.name,
      sku: l.product.sku,
      hsnCode: l.product.hsnCode || '',
      description: l.description || l.product.description,
      quantity: l.qty,
      unit: l.product.unit || 'PCS',
      rate: l.rate,
      taxRate: l.taxRate,
      ...amounts[i],
    }));

    // 2. take the stock out (only if still available - safe with several counters)
    for (const l of lines) {
      const taking = await changeStock({ tenant, product: l.product._id, quantity: -l.qty });
      if (!taking) {
        await putBack();
        return fail(res, 400, `Insufficient stock for ${l.product.name}. It was sold elsewhere just now - check the stock and try again.`);
      }
      l.before = taking.previousQuantity;
      taken.push({ id: l.product._id, qty: l.qty });
    }

    // 3. the invoice, already paid and delivered
    const c = body.customer || {};
    const now = new Date();
    const invoice = await Invoice.create({
      tenant,
      customer: {
        name: String(c.name || '').trim() || 'Walk-in Customer',
        email: c.email || undefined,
        phone: c.phone || undefined,
        gstNumber: c.gstNumber || undefined,
      },
      billingAddress: body.billingAddress || {},
      shippingAddress: body.shippingAddress || body.billingAddress || {},
      items,
      subtotal,
      discountType,
      discountValue: dv,
      discountAmount,
      taxBreakdown: taxBreakdown(country, totalTax, lines.map((l) => l.taxRate)),
      totalTax,
      shippingCharges: 0,
      grandTotal,
      amountInWords: numberToWords(grandTotal, country.code),
      status: paymentMethod === 'credit' ? 'delivered' : 'paid',
      dispatchStatus: 'delivered',
      dispatchedAt: now,
      dispatchedBy: req.user.id,
      deliveredAt: now,
      deliveredBy: req.user.id,
      stockDeducted: true,
      stockDeductedAt: now,
      paymentMethod,
      paymentDate: paymentMethod === 'credit' ? undefined : now,
      paymentReference: body.paymentReference || undefined,
      notes: 'POS Sale',
      createdBy: req.user.id,
    }).catch(async (e) => { await putBack(); throw e; });

    // 4. stock movements + payment received (the sale is already complete; never undo it here)
    for (const l of lines) {
      await StockMovement.create({
        tenant,
        product: l.product._id,
        type: 'out',
        quantity: l.qty,
        previousQuantity: l.before,
        newQuantity: l.before - l.qty,
        reason: 'sale',
        reference: invoice.invoiceNumber,
        referenceType: 'invoice',
        referenceId: invoice._id,
        referenceModel: 'Invoice',
        warehouse: l.product.location?.warehouse || 'Main',
        notes: `POS sale to ${invoice.customer.name}`,
        performedBy: req.user.id,
      }).catch((e) => console.error('POS stock movement:', e.message));
    }
    if (paymentMethod !== 'credit' && grandTotal > 0) {
      await Payment.create({
        tenant,
        referenceType: 'invoice',
        referenceId: invoice._id,
        referenceModel: 'Invoice',
        referenceNumber: invoice.invoiceNumber,
        party: {
          type: 'customer',
          ...(isValidObjectId(body.customerId) ? { id: body.customerId, model: 'Customer' } : {}),
          name: invoice.customer.name,
          phone: invoice.customer.phone,
          email: invoice.customer.email,
        },
        paymentType: 'received',
        paymentDate: now,
        amount: grandTotal,
        paymentMethod,
        transactionReference: body.paymentReference || undefined,
        invoiceAmount: grandTotal,
        previouslyPaid: 0,
        balanceAfterPayment: 0,
        notes: 'POS sale',
        createdBy: req.user.id,
      }).catch((e) => console.error('POS payment record:', e.message));
    }

    const received = Number(body.amountReceived);
    res.status(201).json({
      success: true,
      message: `Sale completed: ${invoice.invoiceNumber}`,
      data: invoice,
      change: paymentMethod === 'cash' && Number.isFinite(received) ? round(Math.max(0, received - grandTotal), decimals) : 0,
    });
  } catch (error) {
    await putBack();
    next(error);
  }
};
