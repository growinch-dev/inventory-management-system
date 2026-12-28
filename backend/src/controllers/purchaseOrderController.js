const db = require('../db');
const PurchaseOrder = require('../models/PurchaseOrder');
const Product = require('../models/Product');
const Warehouse = require('../models/Warehouse');
const Customer = require('../models/Customer');
const Batch = require('../models/Batch');
const StockMovement = require('../models/StockMovement');
const { containsText } = require('../utils/search');
const { changeStock } = require('../services/stockService');
const { endOfRange, isDayBefore } = require('../utils/dates');
const { discountError } = require('../utils/amounts');
const httpError = require('../utils/httpError');

// What the order form fills in; status, totals and received quantities are set by the server
const FORM_FIELDS = [
  'poDate', 'expectedDeliveryDate', 'deliveryWarehouse', 'deliveryAddress', 'discountType', 'discountValue',
  'shippingCharges', 'paymentMethod', 'paymentDueDate', 'termsAndConditions', 'notes', 'internalNotes',
];

/** Checks what was sent and returns the fields to store. `order` = the draft being edited. */
async function readOrder(req, order) {
  const { body, user: { tenant } } = req;
  const data = {};
  for (const field of FORM_FIELDS) if (body[field] !== undefined) data[field] = body[field] === '' ? null : body[field];

  const vendorId = body.customer?._id || body.customer;
  if (!order || (vendorId && String(vendorId) !== String(order.customer))) {
    const vendor = vendorId && await Customer.findOne({ _id: vendorId, tenant });
    if (!vendor) throw httpError(404, 'Vendor not found');
    Object.assign(data, {
      customer: vendor._id, customerName: vendor.name, customerEmail: vendor.email, customerPhone: vendor.phone, customerGst: vendor.gstNumber,
    });
  }

  if (data.deliveryWarehouse && !(await Warehouse.findOne({ _id: data.deliveryWarehouse, tenant }))) throw httpError(400, 'Warehouse not found');

  if (body.items || !order) {
    if (!Array.isArray(body.items) || !body.items.length) throw httpError(400, 'Please add at least one item');
    data.items = [];
    for (const item of body.items) {
      const product = await Product.findOne({ _id: item.product?._id || item.product, tenant });
      if (!product) throw httpError(400, `Product not found: ${item.productName || item.product}`);
      const quantity = Number(item.quantity);
      const rate = Number(item.rate);
      if (!Number.isInteger(quantity) || quantity < 1) throw httpError(400, `Quantity of ${product.name} must be a whole number above 0`);
      if (!Number.isFinite(rate) || rate < 0) throw httpError(400, `Price of ${product.name} is not valid`);
      data.items.push({
        product: product._id,
        productName: product.name,
        sku: product.sku,
        hsnCode: product.hsnCode,
        description: item.description,
        unit: product.unit || 'PCS',
        quantity,
        rate,
        taxRate: Number(item.taxRate ?? product.taxRate ?? 0),
        batchNumber: item.batchNumber,
        manufacturingDate: item.manufacturingDate || undefined,
        expiryDate: item.expiryDate || undefined,
      });
    }
  }

  const next = { ...(order ? order.toObject() : {}), ...data };
  if (isDayBefore(next.expectedDeliveryDate, next.poDate || Date.now())) throw httpError(400, 'Expected delivery cannot be before the order date');
  if (Number(next.shippingCharges) < 0) throw httpError(400, 'Shipping cannot be negative');
  const problem = discountError(next, next.items.reduce((sum, item) => sum + item.quantity * item.rate, 0));
  if (problem) throw httpError(400, problem);
  return data;
}

const lockOrder = async (req) => {
  const order = await PurchaseOrder.findOne({ _id: req.params.id, tenant: req.user.tenant }).forUpdate();
  if (!order) throw httpError(404, 'Purchase order not found');
  return order;
};

// @desc    Get all purchase orders
// @route   GET /api/purchase-orders
// @access  Private
exports.getPurchaseOrders = async (req, res, next) => {
  try {
    const {
      page = 1,
      limit = 20,
      status,
      customer,
      supplier, // legacy filter name
      search,
      startDate,
      endDate,
      sortBy = 'createdAt',
      order = 'desc',
    } = req.query;

    const query = { tenant: req.user.tenant };

    // Filters
    if (status) query.status = status;
    if (customer || supplier) query.customer = customer || supplier;

    if (search) {
      query.$or = [
        { poNumber: containsText(search) },
        { customerName: containsText(search) },
      ];
    }

    if (startDate || endDate) {
      query.poDate = {};
      if (startDate) query.poDate.$gte = new Date(startDate);
      if (endDate) query.poDate.$lte = endOfRange(endDate);
    }

    const total = await PurchaseOrder.countDocuments(query);
    const purchaseOrders = await PurchaseOrder.find(query)
      .populate('customer', 'name email phone')
      .populate('deliveryWarehouse', 'name code')
      .populate('createdBy', 'name')
      .sort({ [sortBy]: order === 'desc' ? -1 : 1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    res.status(200).json({
      success: true,
      count: purchaseOrders.length,
      total,
      totalPages: Math.ceil(total / limit),
      currentPage: parseInt(page),
      data: purchaseOrders,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single purchase order
// @route   GET /api/purchase-orders/:id
// @access  Private
exports.getPurchaseOrder = async (req, res, next) => {
  try {
    const purchaseOrder = await PurchaseOrder.findOne({ _id: req.params.id, tenant: req.user.tenant })
      .populate('customer')
      .populate('deliveryWarehouse')
      .populate('items.product', 'name sku category unit')
      .populate('createdBy', 'name email')
      .populate('confirmedBy', 'name')
      .populate('receivedBy', 'name');

    if (!purchaseOrder) {
      return res.status(404).json({
        success: false,
        message: 'Purchase order not found',
      });
    }

    res.status(200).json({
      success: true,
      data: purchaseOrder,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create purchase order
// @route   POST /api/purchase-orders
// @access  Private
exports.createPurchaseOrder = async (req, res, next) => {
  try {
    const purchaseOrder = await PurchaseOrder.create({
      ...(await readOrder(req)),
      createdBy: req.user.id,
      tenant: req.user.tenant,
    });

    res.status(201).json({ success: true, data: purchaseOrder });
  } catch (error) {
    next(error);
  }
};

// @desc    Update purchase order
// @route   PUT /api/purchase-orders/:id
// @access  Private
exports.updatePurchaseOrder = async (req, res, next) => {
  try {
    const purchaseOrder = await db.withTransaction(async () => {
      const order = await lockOrder(req);
      if (order.status !== 'draft') throw httpError(400, 'Can only update draft purchase orders');
      Object.assign(order, await readOrder(req, order));
      return order.save();
    });

    res.status(200).json({ success: true, data: purchaseOrder });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete purchase order
// @route   DELETE /api/purchase-orders/:id
// @access  Private (Admin/Manager)
exports.deletePurchaseOrder = async (req, res, next) => {
  try {
    const purchaseOrder = await PurchaseOrder.findOne({ _id: req.params.id, tenant: req.user.tenant });

    if (!purchaseOrder) {
      return res.status(404).json({
        success: false,
        message: 'Purchase order not found',
      });
    }

    // Can only delete draft orders
    if (purchaseOrder.status !== 'draft') {
      return res.status(400).json({
        success: false,
        message: 'Can only delete draft purchase orders',
      });
    }

    await purchaseOrder.deleteOne();

    res.status(200).json({
      success: true,
      data: {},
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Confirm purchase order
// @route   PATCH /api/purchase-orders/:id/confirm
// @access  Private
exports.confirmPurchaseOrder = async (req, res, next) => {
  try {
    const purchaseOrder = await PurchaseOrder.findOne({ _id: req.params.id, tenant: req.user.tenant });

    if (!purchaseOrder) {
      return res.status(404).json({
        success: false,
        message: 'Purchase order not found',
      });
    }

    if (purchaseOrder.status !== 'draft') {
      return res.status(400).json({
        success: false,
        message: 'Only draft orders can be confirmed',
      });
    }

    purchaseOrder.status = 'confirmed';
    purchaseOrder.confirmedBy = req.user.id;
    purchaseOrder.confirmedAt = new Date();

    await purchaseOrder.save();

    res.status(200).json({
      success: true,
      data: purchaseOrder,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Receive purchase order items
// @route   PATCH /api/purchase-orders/:id/receive
// @access  Private
exports.receivePurchaseOrder = async (req, res, next) => {
  try {
    const { receivedItems, warehouseId, notes } = req.body || {};
    const tenant = req.user.tenant;
    const arrived = (Array.isArray(receivedItems) ? receivedItems : [])
      .map((item) => ({ ...item, product: String(item.product?._id || item.product), quantity: Number(item.quantity) }))
      .filter((item) => item.quantity !== 0)
      .sort((a, b) => (a.product < b.product ? -1 : 1));
    if (!arrived.length) throw httpError(400, 'Enter the quantity that arrived');

    const purchaseOrder = await db.withTransaction(async () => {
      const order = await lockOrder(req);
      if (!['confirmed', 'partial'].includes(order.status)) throw httpError(400, 'Only confirmed or partial orders can receive items');

      const place = warehouseId || order.deliveryWarehouse;
      const warehouse = place ? await Warehouse.findOne({ _id: place, tenant }) : null;
      if (place && !warehouse) throw httpError(400, 'Warehouse not found');

      for (const received of arrived) {
        const lines = order.items.filter((item) => String(item.product) === received.product);
        if (!lines.length) throw httpError(400, 'This product is not on the purchase order');
        const { productName, rate } = lines[0];
        const pending = lines.reduce((sum, item) => sum + item.quantity - (item.receivedQuantity || 0), 0);
        if (!(received.quantity > 0)) throw httpError(400, `Received quantity of ${productName} is not valid`);
        if (received.quantity > pending) throw httpError(400, `Only ${pending} of ${productName} left to receive`);
        let rest = received.quantity;
        for (const line of lines) {
          const part = Math.min(rest, line.quantity - (line.receivedQuantity || 0));
          line.receivedQuantity = (line.receivedQuantity || 0) + part;
          rest -= part;
        }

        const stock = await changeStock({ tenant, product: received.product, quantity: received.quantity, warehouse });
        if (!stock) throw httpError(400, `Product not found: ${productName}`);
        const { product, previousQuantity } = stock;

        let batchId = null;
        if (received.batchNumber) {
          const batch = await Batch.create({
            product: received.product,
            productName: product.name,
            productSku: product.sku,
            batchNumber: received.batchNumber,
            lotNumber: received.lotNumber,
            manufacturingDate: received.manufacturingDate || undefined,
            expiryDate: received.expiryDate || undefined,
            initialQuantity: received.quantity,
            currentQuantity: received.quantity,
            costPerUnit: rate,
            warehouse: warehouse?._id,
            supplierName: order.customerName,
            purchaseOrder: order._id,
            poNumber: order.poNumber,
            createdBy: req.user.id,
            tenant,
          });
          batchId = batch._id;

          // Update product batch info if single batch tracking
          if (!product.hasBatchTracking) {
            product.batchNumber = received.batchNumber;
            product.expiryDate = received.expiryDate || undefined;
            product.manufacturingDate = received.manufacturingDate || undefined;
            await product.save();
          }
        }

        await StockMovement.create({
          product: received.product,
          type: 'in',
          quantity: received.quantity,
          previousQuantity,
          newQuantity: product.quantity,
          reason: 'purchase',
          reference: order.poNumber,
          referenceType: 'purchase_order',
          referenceId: order._id,
          referenceModel: 'PurchaseOrder',
          batch: batchId,
          batchNumber: received.batchNumber,
          warehouse: warehouse?.name || product.location?.warehouse || 'Main',
          warehouseRef: warehouse?._id,
          notes: notes || `Received from PO ${order.poNumber}`,
          performedBy: req.user.id,
          tenant,
        });
      }

      const complete = order.items.every((item) => (item.receivedQuantity || 0) >= item.quantity);
      order.status = complete ? 'received' : 'partial';
      order.receiptStatus = complete ? 'complete' : 'partial';
      if (complete) {
        order.stockAdded = true;
        order.stockAddedAt = new Date();
      }
      order.receivedBy = req.user.id;
      order.receivedAt = new Date();
      return order.save();
    });

    res.status(200).json({
      success: true,
      data: purchaseOrder,
      message: `Received ${purchaseOrder.totalReceivedItems} of ${purchaseOrder.totalItems} items`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Cancel purchase order
// @route   PATCH /api/purchase-orders/:id/cancel
// @access  Private
exports.cancelPurchaseOrder = async (req, res, next) => {
  try {
    const purchaseOrder = await PurchaseOrder.findOne({ _id: req.params.id, tenant: req.user.tenant });

    if (!purchaseOrder) {
      return res.status(404).json({
        success: false,
        message: 'Purchase order not found',
      });
    }

    if (purchaseOrder.status === 'received') {
      return res.status(400).json({
        success: false,
        message: 'Cannot cancel a fully received order',
      });
    }

    purchaseOrder.status = 'cancelled';
    purchaseOrder.notes = `${purchaseOrder.notes || ''}\nCancelled by ${req.user.name} on ${new Date().toISOString()}`;

    await purchaseOrder.save();

    res.status(200).json({
      success: true,
      data: purchaseOrder,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get purchase order stats
// @route   GET /api/purchase-orders/stats
// @access  Private
exports.getPurchaseOrderStats = async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;

    const dateFilter = {};
    if (startDate) dateFilter.$gte = new Date(startDate);
    if (endDate) dateFilter.$lte = endOfRange(endDate);

    const matchStage = { tenant: req.user.tenant };
    if (Object.keys(dateFilter).length > 0) {
      matchStage.poDate = dateFilter;
    }

    // Status counts
    const byStatus = await PurchaseOrder.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalValue: { $sum: '$grandTotal' },
        },
      },
    ]);

    // Monthly trend
    const monthlyTrend = await PurchaseOrder.aggregate([
      { $match: { tenant: req.user.tenant, status: { $ne: 'cancelled' } } },
      {
        $group: {
          _id: {
            year: { $year: '$poDate' },
            month: { $month: '$poDate' },
          },
          count: { $sum: 1 },
          totalValue: { $sum: '$grandTotal' },
        },
      },
      { $sort: { '_id.year': -1, '_id.month': -1 } },
      { $limit: 12 },
    ]);

    // Top suppliers
    const topSuppliers = await PurchaseOrder.aggregate([
      { $match: { tenant: req.user.tenant, status: { $ne: 'cancelled' } } },
      {
        $group: {
          _id: '$customer',
          supplierName: { $first: '$customerName' },
          customerName: { $first: '$customerName' },
          orderCount: { $sum: 1 },
          totalValue: { $sum: '$grandTotal' },
        },
      },
      { $sort: { totalValue: -1 } },
      { $limit: 5 },
    ]);

    // Pending payments
    const pendingPayments = await PurchaseOrder.aggregate([
      { $match: { tenant: req.user.tenant, paymentStatus: { $in: ['pending', 'partial'] }, status: { $ne: 'cancelled' } } },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          totalAmount: { $sum: { $subtract: ['$grandTotal', '$paidAmount'] } },
        },
      },
    ]);

    res.status(200).json({
      success: true,
      data: {
        byStatus,
        monthlyTrend,
        topSuppliers,
        pendingPayments: pendingPayments[0] || { count: 0, totalAmount: 0 },
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Duplicate purchase order
// @route   POST /api/purchase-orders/:id/duplicate
// @access  Private
exports.duplicatePurchaseOrder = async (req, res, next) => {
  try {
    const originalPo = await PurchaseOrder.findOne({ _id: req.params.id, tenant: req.user.tenant });

    if (!originalPo) {
      return res.status(404).json({
        success: false,
        message: 'Purchase order not found',
      });
    }

    // Create new PO without _id and with reset status
    const newPoData = {
      customer: originalPo.customer,
      customerName: originalPo.customerName,
      customerEmail: originalPo.customerEmail,
      customerPhone: originalPo.customerPhone,
      customerGst: originalPo.customerGst,
      deliveryWarehouse: originalPo.deliveryWarehouse,
      deliveryAddress: originalPo.deliveryAddress,
      items: originalPo.items.map((item) => ({
        product: item.product,
        productName: item.productName,
        sku: item.sku,
        hsnCode: item.hsnCode,
        description: item.description,
        quantity: item.quantity,
        receivedQuantity: 0,
        unit: item.unit,
        rate: item.rate,
        taxRate: item.taxRate,
      })),
      discountType: originalPo.discountType,
      discountValue: originalPo.discountValue,
      shippingCharges: originalPo.shippingCharges,
      termsAndConditions: originalPo.termsAndConditions,
      notes: `Duplicated from ${originalPo.poNumber}`,
      createdBy: req.user.id,
      status: 'draft',
      paymentStatus: 'pending',
      receiptStatus: 'pending',
      tenant: req.user.tenant,
    };

    const newPo = await PurchaseOrder.create(newPoData);

    res.status(201).json({
      success: true,
      data: newPo,
    });
  } catch (error) {
    next(error);
  }
};
