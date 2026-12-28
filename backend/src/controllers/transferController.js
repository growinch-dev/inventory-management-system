const Transfer = require('../models/Transfer');
const Product = require('../models/Product');
const Warehouse = require('../models/Warehouse');
const StockMovement = require('../models/StockMovement');
const db = require('../db');
const { containsText } = require('../utils/search');
const { availableIn, takeFrom, putInto, inWarehouse } = require('../utils/stock');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const sendError = (res, error, message) => {
  if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
  return res.status(500).json({ success: false, message, error: error.message });
};

/** [{ product, quantity }] with one line per product */
const totalsByProduct = (lines, quantityOf) => {
  const totals = new Map();
  for (const line of lines) {
    const id = String(line.product?._id || line.product);
    totals.set(id, (totals.get(id) || 0) + quantityOf(line));
  }
  return totals;
};

// @desc    Get all transfers
// @route   GET /api/transfers
// @access  Private
exports.getTransfers = async (req, res) => {
  try {
    const {
      search,
      status,
      fromWarehouse,
      toWarehouse,
      priority,
      page = 1,
      limit = 20,
    } = req.query;

    const query = { tenant: req.user.tenant };

    if (search) {
      query.$or = [
        { transferNumber: containsText(search) },
        { fromWarehouseName: containsText(search) },
        { toWarehouseName: containsText(search) },
      ];
    }

    if (status) query.status = status;
    if (fromWarehouse) query.fromWarehouse = fromWarehouse;
    if (toWarehouse) query.toWarehouse = toWarehouse;
    if (priority) query.priority = priority;

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const [transfers, total] = await Promise.all([
      Transfer.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .populate('fromWarehouse', 'code name')
        .populate('toWarehouse', 'code name')
        .populate('requestedBy', 'name')
        .populate('items.product', 'name sku'),
      Transfer.countDocuments(query),
    ]);

    res.json({
      success: true,
      data: transfers,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit)),
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to fetch transfers',
      error: error.message,
    });
  }
};

// @desc    Get single transfer
// @route   GET /api/transfers/:id
// @access  Private
exports.getTransfer = async (req, res) => {
  try {
    const transfer = await Transfer.findOne({ _id: req.params.id, tenant: req.user.tenant })
      .populate('fromWarehouse', 'code name address')
      .populate('toWarehouse', 'code name address')
      .populate('requestedBy', 'name email')
      .populate('approvedBy', 'name email')
      .populate('shippedBy', 'name email')
      .populate('receivedBy', 'name email')
      .populate('items.product', 'name sku quantity location');

    if (!transfer) {
      return res.status(404).json({
        success: false,
        message: 'Transfer not found',
      });
    }

    res.json({
      success: true,
      data: transfer,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to fetch transfer',
      error: error.message,
    });
  }
};

// @desc    Create transfer request
// @route   POST /api/transfers
// @access  Private (Admin/Manager)
exports.createTransfer = async (req, res) => {
  try {
    const { fromWarehouse, toWarehouse, items, priority, reason, notes, expectedDeliveryDate } = req.body;

    // Validate warehouses
    const [sourceWH, destWH] = await Promise.all([
      Warehouse.findOne({ _id: fromWarehouse, tenant: req.user.tenant }),
      Warehouse.findOne({ _id: toWarehouse, tenant: req.user.tenant }),
    ]);

    if (!sourceWH) {
      return res.status(400).json({
        success: false,
        message: 'Source warehouse not found',
      });
    }

    if (!destWH) {
      return res.status(400).json({
        success: false,
        message: 'Destination warehouse not found',
      });
    }

    if (fromWarehouse === toWarehouse) {
      return res.status(400).json({
        success: false,
        message: 'Source and destination warehouses must be different',
      });
    }

    // One day of tolerance: "today" depends on the user's time zone
    if (expectedDeliveryDate && new Date(expectedDeliveryDate) < new Date(new Date().setUTCHours(0, 0, 0, 0) - 24 * 60 * 60 * 1000)) {
      throw fail(400, 'Expected delivery cannot be in the past');
    }

    if (!Array.isArray(items) || !items.length) throw fail(400, 'Please add at least one item');
    if (items.some((item) => !(Number(item.quantity) > 0))) throw fail(400, 'Quantity must be above 0');

    // Check the stock in the source warehouse; the same product on several lines counts together
    const validatedItems = [];
    for (const [productId, quantity] of totalsByProduct(items, (item) => Number(item.quantity))) {
      const product = await Product.findOne({ _id: productId, tenant: req.user.tenant });
      if (!product) throw fail(400, `Product not found: ${productId}`);

      const available = availableIn(product, sourceWH);
      if (available <= 0) throw fail(400, `Product ${product.name} is not in ${sourceWH.name} warehouse`);
      if (available < quantity) {
        throw fail(400, `Insufficient stock for ${product.name}. Available: ${available}, Requested: ${quantity}`);
      }

      validatedItems.push({
        product: product._id,
        productName: product.name,
        sku: product.sku,
        quantity,
        notes: items.filter((item) => String(item.product) === productId).map((item) => item.notes).filter(Boolean).join('; ') || undefined,
      });
    }

    const transfer = await Transfer.create({
      fromWarehouse,
      fromWarehouseName: sourceWH.name,
      toWarehouse,
      toWarehouseName: destWH.name,
      items: validatedItems,
      priority,
      reason,
      notes,
      expectedDeliveryDate,
      requestedBy: req.user._id,
      status: 'pending',
      tenant: req.user.tenant,
    });

    const populatedTransfer = await Transfer.findOne({ _id: transfer._id, tenant: req.user.tenant })
      .populate('fromWarehouse', 'code name')
      .populate('toWarehouse', 'code name')
      .populate('requestedBy', 'name');

    res.status(201).json({
      success: true,
      message: 'Transfer request created successfully',
      data: populatedTransfer,
    });
  } catch (error) {
    sendError(res, error, 'Failed to create transfer');
  }
};

// @desc    Products that can leave a warehouse, with the stock there
// @route   GET /api/transfers/products?warehouse=<id>
// @access  Private
exports.getTransferProducts = async (req, res) => {
  try {
    const warehouse = await Warehouse.findOne({ _id: req.query.warehouse, tenant: req.user.tenant });
    if (!warehouse) throw fail(404, 'Warehouse not found');

    const where = inWarehouse(warehouse);
    const products = await Product.find({
      tenant: req.user.tenant,
      isActive: true,
      quantity: { $gt: 0 },
      $or: [...where.$or, { warehouseRef: null }],
    }).select('name sku barcode quantity warehouseRef warehouseStock location').sort({ name: 1 }).lean();

    res.json({
      success: true,
      data: products
        .map((p) => ({ _id: p._id, name: p.name, sku: p.sku, barcode: p.barcode, available: availableIn(p, warehouse) }))
        .filter((p) => p.available > 0),
    });
  } catch (error) {
    sendError(res, error, 'Failed to fetch products');
  }
};

/** Stock movement of one transferred product */
const recordMovement = (transfer, req, item, product, quantity, previousQuantity, direction) => StockMovement.create({
  product: product._id,
  type: 'transfer',
  quantity,
  previousQuantity,
  newQuantity: product.quantity,
  reason: 'transfer',
  reference: transfer.transferNumber,
  referenceType: 'transfer',
  referenceId: transfer._id,
  referenceModel: 'Transfer',
  warehouse: direction === 'out' ? transfer.fromWarehouseName : transfer.toWarehouseName,
  fromWarehouse: transfer.fromWarehouse,
  fromWarehouseName: transfer.fromWarehouseName,
  toWarehouse: transfer.toWarehouse,
  toWarehouseName: transfer.toWarehouseName,
  notes: direction === 'out' ? `Transfer out to ${transfer.toWarehouseName}` : `Transfer in from ${transfer.fromWarehouseName}`,
  performedBy: req.user._id,
  tenant: req.user.tenant,
});

const lockTransfer = async (req) => {
  const transfer = await Transfer.findOne({ _id: req.params.id, tenant: req.user.tenant }).forUpdate();
  if (!transfer) throw fail(404, 'Transfer not found');
  return transfer;
};

// @desc    Ship transfer (deduct from source warehouse): every item, or nothing at all
// @route   PUT /api/transfers/:id/ship
// @access  Private (Admin/Manager)
exports.shipTransfer = async (req, res) => {
  try {
    const { trackingInfo } = req.body || {};
    const transfer = await db.withTransaction(async () => {
      const doc = await lockTransfer(req);
      if (doc.status !== 'pending') throw fail(400, `Cannot ship transfer with status: ${doc.status}`);

      const source = await Warehouse.findOne({ _id: doc.fromWarehouse, tenant: req.user.tenant });
      if (!source) throw fail(400, 'Source warehouse not found');

      const totals = [...totalsByProduct(doc.items, (item) => item.quantity)].sort(([a], [b]) => (a < b ? -1 : 1));
      for (const [productId, quantity] of totals) {
        const item = doc.items.find((i) => String(i.product) === productId);
        const product = await Product.findOne({ _id: productId, tenant: req.user.tenant }).forUpdate();
        const available = product ? availableIn(product, source) : 0;
        if (available < quantity) {
          throw fail(400, `Insufficient stock for ${item.productName}. Available: ${available}, Requested: ${quantity}`);
        }
        const previousQuantity = product.quantity;
        takeFrom(product, source, quantity);
        await product.save();
        await recordMovement(doc, req, item, product, quantity, previousQuantity, 'out');
      }

      doc.status = 'in_transit';
      doc.shippedDate = new Date();
      doc.shippedBy = req.user._id;
      if (trackingInfo) doc.trackingInfo = trackingInfo;
      await doc.save();
      return doc;
    });

    res.json({ success: true, message: 'Transfer shipped successfully', data: transfer });
  } catch (error) {
    sendError(res, error, 'Failed to ship transfer');
  }
};

// @desc    Receive transfer (add to destination warehouse), completely or in parts
// @route   PUT /api/transfers/:id/receive
// @access  Private
exports.receiveTransfer = async (req, res) => {
  try {
    const { receivedItems } = req.body || {};
    if (!Array.isArray(receivedItems)) throw fail(400, 'Received items are required');

    const transfer = await db.withTransaction(async () => {
      const doc = await lockTransfer(req);
      if (!['in_transit', 'partial'].includes(doc.status)) throw fail(400, `Cannot receive transfer with status: ${doc.status}`);

      const destination = await Warehouse.findOne({ _id: doc.toWarehouse, tenant: req.user.tenant });
      if (!destination) throw fail(400, 'Destination warehouse not found');

      const received = [...totalsByProduct(receivedItems, (item) => Number(item.receivedQuantity ?? item.quantity))]
        .sort(([a], [b]) => (a < b ? -1 : 1));
      if (received.some(([, quantity]) => !(quantity >= 0))) throw fail(400, 'Received quantity cannot be negative');
      if (!received.some(([, quantity]) => quantity > 0)) throw fail(400, 'Enter the quantity that arrived');

      for (const [productId, quantity] of received) {
        if (quantity === 0) continue;
        const lines = doc.items.filter((i) => String(i.product) === productId);
        const open = lines.reduce((sum, i) => sum + i.quantity - (i.receivedQuantity || 0), 0);
        if (!lines.length) throw fail(400, 'This product is not part of the transfer');
        if (quantity > open) throw fail(400, `Only ${open} of ${lines[0].productName} still to receive`);

        let left = quantity;
        for (const line of lines) {
          const part = Math.min(left, line.quantity - (line.receivedQuantity || 0));
          line.receivedQuantity = (line.receivedQuantity || 0) + part;
          left -= part;
        }

        const product = await Product.findOne({ _id: productId, tenant: req.user.tenant }).forUpdate();
        if (!product) throw fail(400, `Product not found: ${lines[0].productName}`);
        const previousQuantity = product.quantity;
        putInto(product, destination, quantity);
        await product.save();
        await recordMovement(doc, req, lines[0], product, quantity, previousQuantity, 'in');
      }

      doc.status = doc.items.every((i) => (i.receivedQuantity || 0) >= i.quantity) ? 'completed' : 'partial';
      doc.receivedDate = new Date();
      doc.receivedBy = req.user._id;
      await doc.save();
      return doc;
    });

    res.json({
      success: true,
      message: transfer.status === 'completed' ? 'Transfer completed successfully' : 'Partial transfer received',
      data: transfer,
    });
  } catch (error) {
    sendError(res, error, 'Failed to receive transfer');
  }
};

// @desc    Cancel transfer
// @route   PUT /api/transfers/:id/cancel
// @access  Private (Admin/Manager)
exports.cancelTransfer = async (req, res) => {
  try {
    const transfer = await db.withTransaction(async () => {
      const doc = await lockTransfer(req);
      if (!['draft', 'pending'].includes(doc.status)) throw fail(400, `Cannot cancel transfer with status: ${doc.status}`);
      doc.status = 'cancelled';
      doc.notes = `${doc.notes || ''}\n[Cancelled by ${req.user.name} on ${new Date().toISOString()}]`;
      await doc.save();
      return doc;
    });

    res.json({ success: true, message: 'Transfer cancelled successfully', data: transfer });
  } catch (error) {
    sendError(res, error, 'Failed to cancel transfer');
  }
};

// @desc    Get transfer statistics
// @route   GET /api/transfers/stats
// @access  Private
exports.getTransferStats = async (req, res) => {
  try {
    const stats = await Transfer.aggregate([
      {
        $match: { tenant: req.user.tenant },
      },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ]);

    const recentTransfers = await Transfer.find({ tenant: req.user.tenant })
      .sort({ createdAt: -1 })
      .limit(5)
      .populate('fromWarehouse', 'code name')
      .populate('toWarehouse', 'code name')
      .select('transferNumber status fromWarehouseName toWarehouseName createdAt');

    res.json({
      success: true,
      data: {
        byStatus: stats,
        recent: recentTransfers,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to fetch transfer stats',
      error: error.message,
    });
  }
};
