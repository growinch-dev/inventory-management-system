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
const { isValidObjectId } = require('../db');

const METHODS = ['cash', 'upi', 'bank_transfer', 'cheque', 'credit'];
const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const fail = (res, status, message) => res.status(status).json({ success: false, message });

// @desc    Complete a POS sale
// @route   POST /api/invoices/pos-sale
//          { items: [{ product, quantity, rate?, taxRate? }], customer: { name, phone, email, gstNumber },
//            customerId?, discountType: 'percentage'|'fixed', discountValue, paymentMethod, paymentReference, amountReceived }
exports.posSale = async (req, res, next) => {
  const tenant = req.user.tenant;
  const taken = []; // [{ id, qty }] stock already taken out (put back on failure)
  const putBack = async () => {
    for (const t of taken) await Product.updateOne({ _id: t.id, tenant }, { $inc: { quantity: t.qty } }).catch(() => {});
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
      if (!Number.isFinite(qty) || qty <= 0) return fail(res, 400, 'Quantities must be more than 0');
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
    const subtotal = r2(lines.reduce((s, l) => s + l.qty * l.rate, 0));
    const dv = Math.max(0, Number(body.discountValue) || 0);
    const discountType = body.discountType === 'fixed' ? 'fixed' : 'percentage';
    const discountAmount = r2(Math.min(subtotal, discountType === 'percentage' ? (subtotal * Math.min(dv, 100)) / 100 : dv));
    const factor = subtotal > 0 ? (subtotal - discountAmount) / subtotal : 0;
    const items = lines.map((l) => {
      const taxableAmount = r2(l.qty * l.rate * factor);
      const taxAmount = r2((taxableAmount * l.taxRate) / 100);
      return {
        product: l.product._id,
        productName: l.product.name,
        sku: l.product.sku,
        hsnCode: l.product.hsnCode || '',
        description: l.description || l.product.description,
        quantity: l.qty,
        unit: l.product.unit || 'PCS',
        rate: l.rate,
        taxRate: l.taxRate,
        taxableAmount,
        taxAmount,
        totalAmount: r2(taxableAmount + taxAmount),
      };
    });
    const totalTax = r2(items.reduce((s, i) => s + i.taxAmount, 0));
    const grandTotal = r2(subtotal - discountAmount + totalTax);
    const rates = [...new Set(items.map((i) => i.taxRate))];
    const half = rates.length === 1 ? rates[0] / 2 : 0;
    const country = await countryForTenant(tenant);

    // 2. take the stock out (only if still available - safe with several counters)
    for (const l of lines) {
      const r = await Product.updateOne({ _id: l.product._id, tenant, quantity: { $gte: l.qty } }, { $inc: { quantity: -l.qty } });
      if (!r.modifiedCount) {
        await putBack();
        return fail(res, 400, `Insufficient stock for ${l.product.name}. It was sold elsewhere just now - check the stock and try again.`);
      }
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
      // India: CGST + SGST; other countries: one tax (kept in "igst")
      taxBreakdown: country.splitTax
        ? { cgst: { rate: half, amount: r2(totalTax / 2) }, sgst: { rate: half, amount: r2(totalTax / 2) }, igst: { rate: 0, amount: 0 } }
        : { cgst: { rate: 0, amount: 0 }, sgst: { rate: 0, amount: 0 }, igst: { rate: rates.length === 1 ? rates[0] : 0, amount: totalTax } },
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
        previousQuantity: l.product.quantity,
        newQuantity: l.product.quantity - l.qty,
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
      change: paymentMethod === 'cash' && Number.isFinite(received) ? r2(Math.max(0, received - grandTotal)) : 0,
    });
  } catch (error) {
    await putBack();
    next(error);
  }
};
