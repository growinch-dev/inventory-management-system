const db = require('../db');
const DeliveryChallan = require('../models/DeliveryChallan');
const Product = require('../models/Product');
const Invoice = require('../models/Invoice');
const DemoIssue = require('../models/DemoIssue');
const { containsText } = require('../utils/search');
const { moveLines } = require('../services/stockService');
const { countryForTenant } = require('../services/countryService');
const { round, documentTotals, discountError, taxBreakdown } = require('../utils/amounts');
const { endOfRange, isDayBefore, startOfToday } = require('../utils/dates');
const numberToWords = require('../utils/numberToWords');
const httpError = require('../utils/httpError');

const { RETURNABLE_TYPES, OUT_STATUSES } = DeliveryChallan;

// What the challan form fills in; status, stock and returns are set by the server
const FORM_FIELDS = [
  'challanType', 'challanDate', 'consignee', 'deliveryAddress', 'transportMode', 'transportDetails', 'expectedReturnDate',
  'expectedDeliveryDate', 'purpose', 'termsAndConditions', 'remarks', 'internalNotes', 'linkedDocument',
];

/** Checks what was sent and returns the fields to store. `challan` = the draft being edited. */
async function readChallan(req, challan) {
  const { body, user: { tenant } } = req;
  const data = {};
  for (const field of FORM_FIELDS) if (body[field] !== undefined) data[field] = body[field] === '' ? null : body[field];

  if (body.items || !challan) {
    if (!Array.isArray(body.items) || !body.items.length) throw httpError(400, 'Please add at least one item');
    const { decimals } = await countryForTenant(tenant);
    data.items = [];
    for (const item of body.items) {
      const product = await Product.findOne({ _id: item.product?._id || item.product, tenant });
      if (!product) throw httpError(404, `Product not found: ${item.productName || item.product}`);
      const quantity = Number(item.quantity);
      const rate = Number(item.rate ?? product.unitPrice ?? 0);
      if (!Number.isInteger(quantity) || quantity < 1) throw httpError(400, `Quantity of ${product.name} must be a whole number above 0`);
      if (!Number.isFinite(rate) || rate < 0) throw httpError(400, `Price of ${product.name} is not valid`);
      data.items.push({
        product: product._id,
        productName: product.name,
        sku: product.sku,
        hsnCode: product.hsnCode || '',
        description: item.description || product.description,
        quantity,
        unit: item.unit || product.unit,
        rate,
        amount: round(rate * quantity, decimals ?? 2),
        serialNumbers: item.serialNumbers || [],
        batchNumber: item.batchNumber || '',
      });
    }
  }

  const type = data.challanType || challan?.challanType;
  if (!RETURNABLE_TYPES.includes(type)) data.expectedReturnDate = null;
  const returnDate = data.expectedReturnDate === undefined ? challan?.expectedReturnDate : data.expectedReturnDate;
  if (isDayBefore(returnDate, data.challanDate || challan?.challanDate || Date.now())) {
    throw httpError(400, 'Expected return date cannot be before the challan date');
  }
  return data;
}

const lockChallan = async (req) => {
  const challan = await DeliveryChallan.findOne({ _id: req.params.id, tenant: req.user.tenant }).forUpdate();
  if (!challan) throw httpError(404, 'Delivery Challan not found');
  return challan;
};

const movementOf = (challan) => ({
  reference: challan.challanNumber, referenceType: 'delivery_challan', referenceId: challan._id, referenceModel: 'DeliveryChallan',
});

// @desc    Get all delivery challans
// @route   GET /api/delivery-challans
exports.getDeliveryChallans = async (req, res, next) => {
  try {
    const {
      page = 1,
      limit = 20,
      status,
      challanType,
      returnStatus,
      startDate,
      endDate,
      search,
      sortBy = 'createdAt',
      order = 'desc',
    } = req.query;

    const query = { tenant: req.user.tenant };

    if (status) query.status = status;
    if (challanType) query.challanType = challanType;
    if (returnStatus) query.returnStatus = returnStatus;

    if (startDate || endDate) {
      query.challanDate = {};
      if (startDate) query.challanDate.$gte = new Date(startDate);
      if (endDate) query.challanDate.$lte = endOfRange(endDate);
    }

    if (search) {
      query.$or = [
        { challanNumber: containsText(search) },
        { 'consignee.name': containsText(search) },
        { purpose: containsText(search) },
      ];
    }

    const total = await DeliveryChallan.countDocuments(query);
    const challans = await DeliveryChallan.find(query)
      .populate('items.product', 'name sku')
      .populate('createdBy', 'name')
      .populate('preparedBy', 'name')
      .sort({ [sortBy]: order === 'desc' ? -1 : 1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    res.status(200).json({
      success: true,
      count: challans.length,
      total,
      totalPages: Math.ceil(total / limit),
      currentPage: parseInt(page),
      data: challans,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single delivery challan
// @route   GET /api/delivery-challans/:id
exports.getDeliveryChallan = async (req, res, next) => {
  try {
    const challan = await DeliveryChallan.findOne({ _id: req.params.id, tenant: req.user.tenant })
      .populate('items.product')
      .populate('returnedItems.product', 'name sku')
      .populate('createdBy', 'name')
      .populate('preparedBy', 'name')
      .populate('dispatchedBy', 'name')
      .populate('invoiceReference');

    if (!challan) {
      return res.status(404).json({
        success: false,
        message: 'Delivery Challan not found',
      });
    }

    res.status(200).json({
      success: true,
      data: challan,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create delivery challan
// @route   POST /api/delivery-challans
exports.createDeliveryChallan = async (req, res, next) => {
  try {
    const challan = await DeliveryChallan.create({
      ...(await readChallan(req)),
      preparedBy: req.user.id,
      createdBy: req.user.id,
      tenant: req.user.tenant,
    });

    res.status(201).json({ success: true, data: challan });
  } catch (error) {
    next(error);
  }
};

// @desc    Update delivery challan
// @route   PUT /api/delivery-challans/:id
exports.updateDeliveryChallan = async (req, res, next) => {
  try {
    const challan = await db.withTransaction(async () => {
      const doc = await lockChallan(req);
      if (doc.status !== 'draft') throw httpError(400, `Cannot edit challan with status: ${doc.status}`);
      Object.assign(doc, await readChallan(req, doc));
      doc.returnStatus = 'not_applicable'; // set again from the challan type when saved
      return doc.save();
    });

    res.status(200).json({ success: true, data: challan });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete delivery challan
// @route   DELETE /api/delivery-challans/:id
exports.deleteDeliveryChallan = async (req, res, next) => {
  try {
    const challan = await DeliveryChallan.findOne({ _id: req.params.id, tenant: req.user.tenant });

    if (!challan) {
      return res.status(404).json({
        success: false,
        message: 'Delivery Challan not found',
      });
    }

    if (challan.stockDeducted) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete challan with deducted stock. Return items first.',
      });
    }

    await challan.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Delivery Challan deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Dispatch delivery challan (deduct stock)
// @route   PATCH /api/delivery-challans/:id/dispatch
exports.dispatchChallan = async (req, res, next) => {
  try {
    const { transportDetails } = req.body || {};
    const challan = await db.withTransaction(async () => {
      const doc = await lockChallan(req);
      if (doc.status !== 'draft') throw httpError(400, `Cannot dispatch challan with status: ${doc.status}`);

      await moveLines(req, doc.items, -1, {
        ...movementOf(doc), reason: 'demo', notes: `Delivery Challan: ${doc.challanType} to ${doc.consignee.name}`,
      });
      doc.status = 'dispatched';
      doc.dispatchDate = new Date();
      doc.stockDeducted = true;
      doc.stockDeductedAt = new Date();
      doc.dispatchedBy = req.user.id;
      if (transportDetails) {
        // empty boxes in the dispatch dialog do not wipe what the challan already has
        const filled = Object.fromEntries(Object.entries(transportDetails).filter(([, value]) => value));
        doc.transportDetails = { ...doc.transportDetails, ...filled };
      }
      return doc.save();
    });

    res.status(200).json({ success: true, message: 'Delivery Challan dispatched successfully', data: challan });
  } catch (error) {
    next(error);
  }
};

// @desc    Mark challan as delivered
// @route   PATCH /api/delivery-challans/:id/deliver
exports.deliverChallan = async (req, res, next) => {
  try {
    const challan = await DeliveryChallan.findOne({ _id: req.params.id, tenant: req.user.tenant });

    if (!challan) {
      return res.status(404).json({
        success: false,
        message: 'Delivery Challan not found',
      });
    }

    if (!['dispatched', 'in_transit'].includes(challan.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot mark as delivered. Current status: ${challan.status}`,
      });
    }

    const { receivedBy, acknowledgmentNotes } = req.body;

    challan.status = 'delivered';
    challan.actualDeliveryDate = new Date();
    challan.receivedBy = receivedBy || '';
    challan.receivedDate = new Date();
    challan.acknowledgmentReceived = true;
    challan.acknowledgmentDate = new Date();
    challan.acknowledgmentNotes = acknowledgmentNotes || '';
    await challan.save();

    res.status(200).json({
      success: true,
      message: 'Delivery Challan marked as delivered',
      data: challan,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Return items from delivery challan
// @route   PATCH /api/delivery-challans/:id/return
exports.returnItems = async (req, res, next) => {
  try {
    const { returnedItems } = req.body || {};
    if (!Array.isArray(returnedItems) || !returnedItems.length) throw httpError(400, 'Please enter return quantities');

    const challan = await db.withTransaction(async () => {
      const doc = await lockChallan(req);
      if (!OUT_STATUSES.includes(doc.status)) throw httpError(400, `Cannot process return for status: ${doc.status}`);

      const good = [];
      for (const { product, quantityReturned, condition = 'good', notes } of returnedItems) {
        const lines = doc.items.filter((item) => String(item.product) === String(product));
        if (!lines.length) throw httpError(400, `Item not found in challan: ${product}`);
        const { productName } = lines[0];
        const quantity = Number(quantityReturned);
        if (!(quantity > 0)) throw httpError(400, `Return quantity of ${productName} is not valid`);
        const issued = lines.reduce((sum, item) => sum + item.quantity, 0);
        const before = doc.returnedItems.filter((r) => String(r.product) === String(product)).reduce((sum, r) => sum + r.quantityReturned, 0);
        if (before + quantity > issued) throw httpError(400, `Cannot return more than issued quantity for ${productName}`);

        if (condition === 'good') good.push({ product, productName, quantity });
        doc.returnedItems.push({ product, quantityReturned: quantity, returnDate: new Date(), condition, notes: notes || '' });
      }
      // only goods in good condition go back into stock
      await moveLines(req, good, 1, { ...movementOf(doc), reason: 'return', notes: `Return from ${doc.consignee.name} - good` });

      const totalReturned = doc.returnedItems.reduce((sum, r) => sum + r.quantityReturned, 0);
      if (totalReturned >= doc.totalQuantity) {
        doc.returnStatus = 'complete';
        doc.status = 'returned';
        doc.actualReturnDate = new Date();
        doc.stockRestored = true;
        doc.stockRestoredAt = new Date();
      } else {
        doc.returnStatus = 'partial';
        doc.status = 'partial_return';
      }
      return doc.save();
    });

    res.status(200).json({ success: true, message: 'Items returned successfully', data: challan });
  } catch (error) {
    next(error);
  }
};

// @desc    Convert delivery challan to invoice
// @route   PATCH /api/delivery-challans/:id/convert-to-invoice
exports.convertToInvoice = async (req, res, next) => {
  try {
    const { itemsToInvoice, discount, shippingCharges } = req.body || {};
    const tenant = req.user.tenant;

    const data = await db.withTransaction(async () => {
      const challan = await lockChallan(req);
      if (challan.convertedToInvoice) throw httpError(400, 'Challan already converted to invoice');
      if (!OUT_STATUSES.includes(challan.status)) throw httpError(400, `Cannot invoice a challan with status: ${challan.status}`);

      // goods that came back in good condition are not sold
      const back = {};
      for (const r of challan.returnedItems || []) if (r.condition === 'good') back[r.product] = (back[r.product] || 0) + r.quantityReturned;
      const kept = challan.items.map((item) => {
        const returned = Math.min(back[item.product] || 0, item.quantity);
        if (returned) back[item.product] -= returned;
        return { item, quantity: item.quantity - returned };
      });

      const lines = [];
      for (const { item, quantity: left } of kept) {
        const wanted = itemsToInvoice?.find((i) => String(i.product) === String(item.product));
        if (itemsToInvoice && !wanted) continue;
        const quantity = Math.min(left, Number(wanted?.quantity ?? left));
        if (!(quantity > 0)) continue;
        const product = await Product.findOne({ _id: item.product, tenant });
        lines.push({
          product: item.product,
          productName: item.productName || product?.name,
          sku: item.sku || product?.sku,
          hsnCode: item.hsnCode,
          description: item.description,
          quantity,
          unit: item.unit,
          rate: Number(wanted?.rate ?? item.rate) || 0,
          taxRate: product?.taxRate ?? 0, // 0% is a real rate (same rule as invoices and POS)
        });
      }
      if (!lines.length) throw httpError(400, 'Everything on this challan came back: nothing to invoice');

      const country = await countryForTenant(tenant);
      const terms = { discountType: 'fixed', discountValue: Number(discount) || 0, shippingCharges: Number(shippingCharges) || 0 };
      const problem = discountError(terms, lines.reduce((sum, l) => sum + l.quantity * l.rate, 0));
      if (problem) throw httpError(400, problem);
      const { items: amounts, ...totals } = documentTotals(lines, terms, country.decimals ?? 2);
      const { consignee, deliveryAddress } = challan;

      const invoice = await Invoice.create({
        customer: { name: consignee.name, phone: consignee.phone, gstNumber: consignee.gstNumber },
        billingAddress: { street: consignee.address, city: consignee.city, state: consignee.state, pincode: consignee.pincode },
        shippingAddress: {
          street: deliveryAddress?.address || consignee.address,
          city: deliveryAddress?.city || consignee.city,
          state: deliveryAddress?.state || consignee.state,
          pincode: deliveryAddress?.pincode || consignee.pincode,
        },
        items: lines.map((line, i) => ({ ...line, ...amounts[i] })),
        ...terms,
        ...totals,
        taxBreakdown: taxBreakdown(country, totals.totalTax, lines.map((l) => l.taxRate)),
        amountInWords: numberToWords(totals.grandTotal, country.code),
        status: 'dispatched', // Already dispatched via challan
        stockDeducted: true, // Stock already deducted via challan
        notes: `Converted from Delivery Challan: ${challan.challanNumber}`,
        createdBy: req.user.id,
        tenant,
      });

      challan.convertedToInvoice = true;
      challan.invoiceReference = invoice._id;
      challan.status = 'converted';
      await challan.save();
      return { challan, invoice };
    });

    res.status(200).json({ success: true, message: 'Delivery Challan converted to Invoice successfully', data });
  } catch (error) {
    next(error);
  }
};

// @desc    Get delivery challan stats
// @route   GET /api/delivery-challans/stats
exports.getStats = async (req, res, next) => {
  try {
    const stats = await DeliveryChallan.aggregate([
      {
        $match: { tenant: req.user.tenant },
      },
      {
        $facet: {
          byStatus: [
            { $group: { _id: '$status', count: { $sum: 1 }, value: { $sum: '$totalValue' } } },
          ],
          byType: [
            { $group: { _id: '$challanType', count: { $sum: 1 }, value: { $sum: '$totalValue' } } },
          ],
          pendingReturns: [
            { $match: { returnStatus: 'pending', status: { $in: ['dispatched', 'delivered'] } } },
            { $count: 'count' },
          ],
          overdueReturns: [
            {
              $match: {
                expectedReturnDate: { $lt: startOfToday() },
                returnStatus: { $in: ['pending', 'partial'] },
                status: { $in: OUT_STATUSES }, // a draft has not left yet
              },
            },
            { $count: 'count' },
          ],
          thisMonth: [
            {
              $match: {
                challanDate: {
                  $gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
                },
              },
            },
            { $group: { _id: null, count: { $sum: 1 }, value: { $sum: '$totalValue' } } },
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

// @desc    Get overdue returns
// @route   GET /api/delivery-challans/overdue
exports.getOverdueReturns = async (req, res, next) => {
  try {
    const overdueChallans = await DeliveryChallan.find({
      tenant: req.user.tenant,
      expectedReturnDate: { $lt: startOfToday() },
      returnStatus: { $in: ['pending', 'partial'] },
      status: { $in: OUT_STATUSES },
    })
      .populate('items.product', 'name sku')
      .sort({ expectedReturnDate: 1 });

    res.status(200).json({
      success: true,
      count: overdueChallans.length,
      data: overdueChallans,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create challan from invoice
// @route   POST /api/delivery-challans/from-invoice/:invoiceId
exports.createFromInvoice = async (req, res, next) => {
  try {
    const invoice = await Invoice.findOne({ _id: req.params.invoiceId, tenant: req.user.tenant });

    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: 'Invoice not found',
      });
    }

    const { challanType, expectedReturnDate, transportDetails, purpose } = req.body;

    const items = invoice.items.map(item => ({
      product: item.product,
      productName: item.productName,
      sku: item.sku,
      hsnCode: item.hsnCode,
      description: item.description,
      quantity: item.quantity,
      unit: item.unit,
      rate: item.rate,
      amount: item.taxableAmount,
    }));

    const challan = await DeliveryChallan.create({
      challanType: challanType || 'non_returnable',
      linkedDocument: {
        type: 'invoice',
        reference: invoice._id,
        referenceModel: 'Invoice',
        referenceNumber: invoice.invoiceNumber,
      },
      consignee: {
        name: invoice.customer.name,
        address: invoice.billingAddress?.street,
        city: invoice.billingAddress?.city,
        state: invoice.billingAddress?.state,
        pincode: invoice.billingAddress?.pincode,
        phone: invoice.customer.phone,
        gstNumber: invoice.customer.gstNumber,
      },
      deliveryAddress: {
        address: invoice.shippingAddress?.street,
        city: invoice.shippingAddress?.city,
        state: invoice.shippingAddress?.state,
        pincode: invoice.shippingAddress?.pincode,
      },
      items,
      expectedReturnDate,
      transportDetails,
      purpose: purpose || `Delivery for Invoice: ${invoice.invoiceNumber}`,
      preparedBy: req.user.id,
      createdBy: req.user.id,
      tenant: req.user.tenant,
    });

    res.status(201).json({
      success: true,
      data: challan,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create challan from demo issue
// @route   POST /api/delivery-challans/from-demo-issue/:demoIssueId
exports.createFromDemoIssue = async (req, res, next) => {
  try {
    const demoIssue = await DemoIssue.findOne({ _id: req.params.demoIssueId, tenant: req.user.tenant });

    if (!demoIssue) {
      return res.status(404).json({
        success: false,
        message: 'Demo Issue not found',
      });
    }

    const { transportDetails } = req.body;

    // Get product details for items
    const items = [];
    for (const item of demoIssue.items) {
      const product = await Product.findOne({ _id: item.product, tenant: req.user.tenant });
      items.push({
        product: item.product,
        productName: product?.name || '',
        sku: product?.sku || '',
        hsnCode: product?.hsnCode || '',
        quantity: item.quantity,
        unit: product?.unit || 'PCS',
        rate: product?.unitPrice || 0,
        amount: (product?.unitPrice || 0) * item.quantity,
      });
    }

    const challan = await DeliveryChallan.create({
      challanType: 'demo',
      linkedDocument: {
        type: 'demo_issue',
        reference: demoIssue._id,
        referenceModel: 'DemoIssue',
        referenceNumber: demoIssue.issueNumber,
      },
      consignee: {
        name: demoIssue.hospital.name,
        address: demoIssue.hospital.address,
        city: demoIssue.hospital.city,
        state: demoIssue.hospital.state,
        pincode: demoIssue.hospital.pincode,
        phone: demoIssue.contactPerson?.phone,
      },
      items,
      expectedReturnDate: demoIssue.expectedReturnDate,
      transportDetails,
      purpose: `Samples / trial items for ${demoIssue.hospital.name}`,
      preparedBy: req.user.id,
      createdBy: req.user.id,
      tenant: req.user.tenant,
    });

    res.status(201).json({
      success: true,
      data: challan,
    });
  } catch (error) {
    next(error);
  }
};
