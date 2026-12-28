const db = require('../db');
const Invoice = require('../models/Invoice');
const DeliveryChallan = require('../models/DeliveryChallan');
const Customer = require('../models/Customer');
const Product = require('../models/Product');
const numberToWords = require('../utils/numberToWords');
const { countryForTenant } = require('../services/countryService');
const { containsText } = require('../utils/search');
const { endOfRange, isDayBefore } = require('../utils/dates');
const { documentTotals, discountError, taxBreakdown } = require('../utils/amounts');
const { lockInvoice, stockIsOut, takeStock, returnStock, paidSoFar, payInvoice } = require('../services/invoiceService');
const httpError = require('../utils/httpError');

// @desc    Get all invoices
// @route   GET /api/invoices
exports.getInvoices = async (req, res, next) => {
  try {
    const {
      page = 1,
      limit = 20,
      status,
      startDate,
      endDate,
      search,
      sortBy = 'createdAt',
      order = 'desc',
    } = req.query;

    const query = { tenant: req.user.tenant };

    if (status) {
      // one status, or several: status=confirmed,dispatched
      query.status = String(status).includes(",") ? { $in: String(status).split(",").map((x) => x.trim()) } : status;
    }

    if (startDate || endDate) {
      query.invoiceDate = {};
      if (startDate) query.invoiceDate.$gte = new Date(startDate);
      if (endDate) query.invoiceDate.$lte = endOfRange(endDate);
    }

    if (search) {
      query.$or = [
        { invoiceNumber: containsText(search) },
        { 'customer.name': containsText(search) },
      ];
    }

    const total = await Invoice.countDocuments(query);
    const invoices = await Invoice.find(query)
      .populate('createdBy', 'name')
      .sort({ [sortBy]: order === 'desc' ? -1 : 1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    res.status(200).json({
      success: true,
      count: invoices.length,
      total,
      totalPages: Math.ceil(total / limit),
      currentPage: parseInt(page),
      data: invoices,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single invoice
// @route   GET /api/invoices/:id
exports.getInvoice = async (req, res, next) => {
  try {
    const invoice = await Invoice.findOne({ _id: req.params.id, tenant: req.user.tenant })
      .populate('items.product')
      .populate('createdBy', 'name');

    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found',
      });
    }

    res.status(200).json({
      success: true,
      data: invoice,
      amountPaid: await paidSoFar(invoice),
    });
  } catch (error) {
    next(error);
  }
};

const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));

/**
 * Builds the stored invoice from what the screen or the API sends, for create and edit:
 * customer = an object { name, ... } or a saved customer's id (customer / customerId);
 * item price = rate or unitPrice; totals, tax split and amount in words are always recalculated here.
 */
async function buildInvoice(req, body, existing) {
  const tenant = req.user.tenant;
  // customer
  let customer = body.customer !== undefined ? body.customer : existing?.customer;
  let customerRef = body.customerId || body.customerRef || (typeof customer === 'string' ? customer : null) || existing?.customerRef || null;
  let custDoc = null;
  if (customerRef && (typeof customer === 'string' || !customer?.name || body.customerId)) {
    custDoc = await Customer.findOne({ _id: customerRef, tenant });
    if (!custDoc) throw httpError(400, 'Customer not found');
  }
  if (typeof customer === 'string' || !customer?.name) {
    if (!custDoc) throw httpError(400, 'Please select a customer');
    customer = { name: custDoc.name, email: custDoc.email, phone: custDoc.phone, gstNumber: custDoc.gstNumber, panNumber: custDoc.panNumber };
  }
  const plainAddr = (x) => (x ? { street: x.street, city: x.city, state: x.state, pincode: x.pincode, country: x.country } : undefined);
  const billingAddress = body.billingAddress || (custDoc ? plainAddr(custDoc.billingAddress) : existing?.billingAddress);
  const shippingAddress = body.shippingAddress || (custDoc && custDoc.shippingAddress?.city ? plainAddr(custDoc.shippingAddress) : null) || billingAddress;

  // items
  const items = Array.isArray(body.items) ? body.items : existing?.items || [];
  if (!items.length) throw httpError(400, 'Please add at least one item');
  const processedItems = [];
  for (const item of items) {
    const productId = item.product?._id || item.product;
    const product = productId ? await Product.findOne({ _id: productId, tenant }) : null;
    if (!product) throw httpError(400, `Product not found: ${item.productName || item.name || productId || 'line ' + (processedItems.length + 1)}`);
    const quantity = num(item.quantity);
    const rate = Number.isFinite(num(item.rate)) ? num(item.rate) : Number.isFinite(num(item.unitPrice)) ? num(item.unitPrice) : Number(product.unitPrice || 0);
    if (!Number.isInteger(quantity) || quantity < 1) throw httpError(400, `Quantity of ${product.name} must be a whole number above 0`);
    if (!Number.isFinite(rate) || rate < 0) throw httpError(400, `Price of ${product.name} is not valid`);
    const itemTaxRate = Number.isFinite(num(item.taxRate)) ? num(item.taxRate) : Number(product.taxRate ?? 0);
    processedItems.push({
      product: product._id,
      productName: product.name,
      sku: product.sku,
      hsnCode: item.hsnCode || item.hsn || product.hsnCode || '',
      description: item.description || product.description,
      quantity,
      unit: item.unit || product.unit,
      rate,
      taxRate: itemTaxRate,
    });
  }

  // discount and totals
  const discountType = body.discountType || existing?.discountType || 'percentage';
  const discountValue = Number(body.discountValue ?? existing?.discountValue ?? 0) || 0;
  const shippingCharges = Number(body.shippingCharges ?? existing?.shippingCharges ?? 0) || 0;
  const problem = discountError({ discountType, discountValue }, processedItems.reduce((sum, i) => sum + i.quantity * i.rate, 0));
  if (problem) throw httpError(400, problem);
  const country = await countryForTenant(tenant);
  const { items: amounts, subtotal, discountAmount, totalTax, grandTotal } = documentTotals(processedItems, { discountType, discountValue, shippingCharges }, country.decimals ?? 2);
  processedItems.forEach((item, i) => Object.assign(item, amounts[i]));
  const interState = (body.taxType || '').toLowerCase() === 'igst';

  const data = {
    customer,
    customerRef: custDoc ? custDoc._id : customerRef || undefined,
    billingAddress,
    shippingAddress,
    items: processedItems,
    subtotal,
    discountType,
    discountValue,
    discountAmount,
    taxBreakdown: taxBreakdown(country, totalTax, processedItems.map((i) => i.taxRate), interState),
    totalTax,
    shippingCharges,
    grandTotal,
    amountInWords: numberToWords(grandTotal, country.code),
  };
  for (const k of ['invoiceDate', 'dueDate', 'notes']) if (body[k] !== undefined) data[k] = body[k] || null;
  if (body.termsAndConditions !== undefined || body.terms !== undefined) data.termsAndConditions = body.termsAndConditions ?? body.terms;
  if (data.dueDate === null) data.dueDate = undefined;

  if (isDayBefore(data.dueDate, data.invoiceDate || existing?.invoiceDate || Date.now())) {
    throw httpError(400, 'Due date cannot be before invoice date');
  }

  return data;
}

/** Stock check before an invoice is confirmed (nothing is taken out yet). */
async function checkStock(tenant, items) {
  const need = {};
  for (const it of items) need[String(it.product)] = (need[String(it.product)] || 0) + it.quantity;
  for (const [id, qty] of Object.entries(need)) {
    const p = await Product.findOne({ _id: id, tenant });
    if (p && p.quantity < qty) throw httpError(400, `Insufficient stock for ${p.name}. Available: ${p.quantity}, Required: ${qty}`);
  }
}

// "Save & Send" on the screen sends status "sent": stored as "confirmed" (stock leaves on dispatch or payment)
const wantsConfirmed = (status) => ['sent', 'confirmed'].includes(String(status || '').toLowerCase());

// @desc    Create invoice
// @route   POST /api/invoices
exports.createInvoice = async (req, res, next) => {
  try {
    const data = await buildInvoice(req, req.body || {});
    const confirm = wantsConfirmed(req.body?.status);
    if (confirm) await checkStock(req.user.tenant, data.items);
    const invoice = await Invoice.create({
      ...data,
      tenant: req.user.tenant,
      status: confirm ? 'confirmed' : 'draft',
      createdBy: req.user.id,
    });
    res.status(201).json({ success: true, data: invoice });
  } catch (error) {
    if (error.expose) return res.status(error.statusCode).json({ success: false, message: error.message });
    next(error);
  }
};

// @desc    Update invoice (draft or confirmed; totals recalculated)
// @route   PUT /api/invoices/:id
exports.updateInvoice = async (req, res, next) => {
  try {
    const invoice = await Invoice.findOne({ _id: req.params.id, tenant: req.user.tenant });
    if (!invoice) return res.status(404).json({ success: false, message: 'Invoice not found' });
    if (['paid', 'cancelled'].includes(invoice.status) || stockIsOut(invoice)) {
      return res.status(400).json({ success: false, message: `Cannot edit a ${invoice.status} invoice` });
    }
    const data = await buildInvoice(req, req.body || {}, invoice.toObject ? invoice.toObject() : invoice);
    const confirm = invoice.status === 'draft' && wantsConfirmed(req.body?.status);
    if (confirm || invoice.status === 'confirmed') await checkStock(req.user.tenant, data.items);
    const updated = await Invoice.findOneAndUpdate(
      { _id: req.params.id, tenant: req.user.tenant },
      { $set: { ...data, ...(confirm ? { status: 'confirmed' } : {}) } },
      { new: true, runValidators: true }
    );
    res.status(200).json({ success: true, data: updated });
  } catch (error) {
    if (error.expose) return res.status(error.statusCode).json({ success: false, message: error.message });
    next(error);
  }
};

/** Runs a step on the locked invoice; when it fails, nothing is changed. */
const invoiceStep = (run, message) => async (req, res, next) => {
  try {
    const invoice = await db.withTransaction(async () => {
      const doc = await lockInvoice(req, req.params.id);
      await run(req, doc);
      return doc;
    });
    res.status(200).json({ success: true, message, data: invoice });
  } catch (error) {
    next(error);
  }
};

async function cancel(req, invoice) {
  if (invoice.status === 'cancelled') throw httpError(400, 'This invoice is already cancelled');
  if (invoice.status === 'paid' || await paidSoFar(invoice) > 0) {
    throw httpError(400, 'This invoice has payments and cannot be cancelled');
  }
  const challan = await DeliveryChallan.findOne({ tenant: req.user.tenant, invoiceReference: invoice._id, convertedToInvoice: true }).forUpdate();
  if (challan) {
    // the goods left with the challan: it is open again, and returns are recorded there
    challan.convertedToInvoice = false;
    challan.invoiceReference = null;
    challan.status = challan.returnedItems?.length ? 'partial_return' : 'delivered';
    await challan.save();
  } else if (stockIsOut(invoice)) {
    await returnStock(req, invoice);
  }
  invoice.status = 'cancelled';
  invoice.stockDeducted = false;
  invoice.cancelledAt = new Date();
  invoice.cancelledBy = req.user.id;
  await invoice.save();
}

// @desc    Cancel an invoice that is not paid; dispatched stock goes back
// @route   PATCH /api/invoices/:id/cancel
exports.cancelInvoice = invoiceStep(cancel, 'Invoice cancelled');

// @desc    Mark an invoice as paid (or cancelled)
// @route   PATCH /api/invoices/:id/status
exports.updateInvoiceStatus = invoiceStep(async (req, invoice) => {
  const { status, paymentMethod, paymentReference } = req.body || {};
  if (status === 'cancelled') return cancel(req, invoice);
  if (status !== 'paid') throw httpError(400, 'Use confirm, dispatch or deliver to move the invoice on');
  return payInvoice(req, invoice, { paymentMethod: paymentMethod || 'other', transactionReference: paymentReference || undefined });
}, 'Invoice updated');

// @desc    Delete invoice
// @route   DELETE /api/invoices/:id
exports.deleteInvoice = async (req, res, next) => {
  try {
    const invoice = await Invoice.findOne({ _id: req.params.id, tenant: req.user.tenant });

    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found',
      });
    }

    if (invoice.status === 'paid') {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete paid invoice',
      });
    }
    if (stockIsOut(invoice)) {
      return res.status(400).json({ success: false, message: 'Stock has left for this invoice. Cancel it first.' });
    }

    await invoice.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Invoice deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get invoice stats
// @route   GET /api/invoices/stats
exports.getInvoiceStats = async (req, res, next) => {
  try {
    const currentMonth = new Date();
    currentMonth.setDate(1);
    currentMonth.setHours(0, 0, 0, 0);

    const stats = await Invoice.aggregate([
      {
        $match: { tenant: req.user.tenant },
      },
      {
        $facet: {
          total: [
            { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$grandTotal' } } },
          ],
          byStatus: [
            { $group: { _id: '$status', count: { $sum: 1 }, amount: { $sum: '$grandTotal' } } },
          ],
          thisMonth: [
            { $match: { createdAt: { $gte: currentMonth } } },
            { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$grandTotal' } } },
          ],
        },
      },
    ]);

    res.status(200).json({
      success: true,
      data: stats[0],
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Confirm invoice (ready for dispatch)
// @route   PATCH /api/invoices/:id/confirm
exports.confirmInvoice = async (req, res, next) => {
  try {
    const invoice = await Invoice.findOne({ _id: req.params.id, tenant: req.user.tenant });

    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found',
      });
    }

    if (invoice.status !== 'draft') {
      return res.status(400).json({
        success: false,
        message: `Cannot confirm invoice with status: ${invoice.status}`,
      });
    }

    // Check stock availability for all items
    for (const item of invoice.items) {
      const product = await Product.findOne({ _id: item.product, tenant: req.user.tenant });
      if (!product) {
        return res.status(400).json({
          success: false,
          message: `Product not found: ${item.productName}`,
        });
      }
      if (product.quantity < item.quantity) {
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for ${item.productName}. Available: ${product.quantity}, Required: ${item.quantity}`,
        });
      }
    }

    invoice.status = 'confirmed';
    invoice.dispatchStatus = 'picking';
    await invoice.save();

    res.status(200).json({
      success: true,
      message: 'Invoice confirmed and ready for dispatch',
      data: invoice,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Dispatch invoice (deduct stock and mark as dispatched)
// @route   PATCH /api/invoices/:id/dispatch
exports.dispatchInvoice = invoiceStep(async (req, invoice) => {
  if (!['confirmed', 'draft'].includes(invoice.status)) throw httpError(400, `Cannot dispatch invoice with status: ${invoice.status}`);
  await takeStock(req, invoice, `Dispatched to ${invoice.customer.name}`);
  invoice.status = 'dispatched';
  invoice.dispatchStatus = 'dispatched';
  invoice.dispatchedAt = new Date();
  invoice.dispatchedBy = req.user.id;
  if (req.body?.trackingInfo) invoice.trackingInfo = req.body.trackingInfo;
  await invoice.save();
}, 'Invoice dispatched and stock deducted successfully');

// @desc    Mark invoice as delivered
// @route   PATCH /api/invoices/:id/deliver
exports.deliverInvoice = async (req, res, next) => {
  try {
    const invoice = await Invoice.findOne({ _id: req.params.id, tenant: req.user.tenant });

    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found',
      });
    }

    if (invoice.status !== 'dispatched') {
      return res.status(400).json({
        success: false,
        message: `Cannot mark as delivered. Current status: ${invoice.status}`,
      });
    }

    invoice.status = 'delivered';
    invoice.dispatchStatus = 'delivered';
    invoice.deliveredAt = new Date();
    invoice.deliveredBy = req.user.id;
    await invoice.save();

    res.status(200).json({
      success: true,
      message: 'Invoice marked as delivered',
      data: invoice,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Duplicate invoice
// @route   POST /api/invoices/:id/duplicate
exports.duplicateInvoice = async (req, res, next) => {
  try {
    const originalInvoice = await Invoice.findOne({ _id: req.params.id, tenant: req.user.tenant });

    if (!originalInvoice) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found',
      });
    }

    const newInvoice = await Invoice.create({
      ...originalInvoice.toObject(),
      _id: undefined,
      invoiceNumber: undefined,
      invoiceDate: new Date(),
      status: 'draft',
      paymentDate: undefined,
      paymentMethod: undefined,
      paymentReference: undefined,
      // a copy starts from the beginning: nothing is dispatched yet
      dispatchStatus: 'pending',
      dispatchedAt: undefined,
      dispatchedBy: undefined,
      deliveredAt: undefined,
      deliveredBy: undefined,
      trackingInfo: undefined,
      stockDeducted: false,
      stockDeductedAt: undefined,
      cancelledAt: undefined,
      cancelledBy: undefined,
      dueDate: undefined,
      tenant: req.user.tenant,
      createdBy: req.user.id,
      createdAt: undefined,
      updatedAt: undefined,
    });

    res.status(201).json({
      success: true,
      data: newInvoice,
    });
  } catch (error) {
    next(error);
  }
};
