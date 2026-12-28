const Warehouse = require('../models/Warehouse');
const Product = require('../models/Product');
const { containsText } = require('../utils/search');
const { stockIn, inWarehouse } = require('../utils/stock');
const { countryForTenant } = require('../services/countryService');

/** Products with stock in this warehouse; quantity = the stock there (reorder levels are per product, not per place). */
const productsIn = async (warehouse, tenant) => (await Product.find({ tenant, isActive: true, ...inWarehouse(warehouse) })
  .select('name sku category unitPrice quantity reorderLevel expiryDate warehouseRef warehouseStock location').sort({ name: 1 }).lean())
  .map(({ warehouseRef, warehouseStock, location, ...p }) => ({
    ...p, total: p.quantity, quantity: stockIn({ ...p, warehouseRef, warehouseStock, location }, warehouse),
  }))
  .filter((p) => p.quantity > 0);

// @desc    Get all warehouses
// @route   GET /api/warehouses
// @access  Private
exports.getWarehouses = async (req, res) => {
  try {
    const { search, type, isActive, page = 1, limit = 50 } = req.query;

    const query = { tenant: req.user.tenant };

    if (search) {
      query.$or = [
        { name: containsText(search) },
        { code: containsText(search) },
        { 'address.city': containsText(search) },
      ];
    }

    if (type) {
      query.type = type;
    }

    if (isActive !== undefined) {
      query.isActive = isActive === 'true';
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const [warehouses, total] = await Promise.all([
      Warehouse.find(query)
        .sort({ isDefault: -1, name: 1 })
        .skip(skip)
        .limit(parseInt(limit))
        .populate('createdBy', 'name'),
      Warehouse.countDocuments(query),
    ]);

    res.json({
      success: true,
      data: warehouses,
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
      message: 'Failed to fetch warehouses',
      error: error.message,
    });
  }
};

// @desc    Get single warehouse
// @route   GET /api/warehouses/:id
// @access  Private
exports.getWarehouse = async (req, res) => {
  try {
    const warehouse = await Warehouse.findOne({ _id: req.params.id, tenant: req.user.tenant })
      .populate('createdBy', 'name email');

    if (!warehouse) {
      return res.status(404).json({
        success: false,
        message: 'Warehouse not found',
      });
    }

    const products = await productsIn(warehouse, req.user.tenant);

    res.json({
      success: true,
      data: {
        ...warehouse.toObject(),
        stats: {
          productCount: products.length,
          totalQuantity: products.reduce((sum, p) => sum + p.quantity, 0),
          stockValue: products.reduce((sum, p) => sum + p.quantity * (p.unitPrice || 0), 0),
        },
        products: products.slice(0, 200).map(({ _id, name, sku, quantity }) => ({ _id, name, sku, quantity })),
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to fetch warehouse',
      error: error.message,
    });
  }
};

// @desc    Create warehouse
// @route   POST /api/warehouses
// @access  Private (Admin/Manager)
exports.createWarehouse = async (req, res) => {
  try {
    req.body.tenant = req.user.tenant;
    const warehouseData = {
      ...req.body,
      createdBy: req.user._id,
    };
    if (!warehouseData.address?.country) {
      warehouseData.address = { ...warehouseData.address, country: (await countryForTenant(req.user.tenant)).name };
    }

    const warehouse = await Warehouse.create(warehouseData);

    res.status(201).json({
      success: true,
      message: 'Warehouse created successfully',
      data: warehouse,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'Warehouse code already exists',
      });
    }
    res.status(500).json({
      success: false,
      message: 'Failed to create warehouse',
      error: error.message,
    });
  }
};

// @desc    Update warehouse
// @route   PUT /api/warehouses/:id
// @access  Private (Admin/Manager)
exports.updateWarehouse = async (req, res) => {
  try {
    const warehouse = await Warehouse.findOneAndUpdate(
      { _id: req.params.id, tenant: req.user.tenant },
      req.body,
      { new: true, runValidators: true }
    );

    if (!warehouse) {
      return res.status(404).json({
        success: false,
        message: 'Warehouse not found',
      });
    }

    res.json({
      success: true,
      message: 'Warehouse updated successfully',
      data: warehouse,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'Warehouse code already exists',
      });
    }
    res.status(500).json({
      success: false,
      message: 'Failed to update warehouse',
      error: error.message,
    });
  }
};

// @desc    Delete warehouse
// @route   DELETE /api/warehouses/:id
// @access  Private (Admin)
exports.deleteWarehouse = async (req, res) => {
  try {
    const warehouse = await Warehouse.findOne({ _id: req.params.id, tenant: req.user.tenant });

    if (!warehouse) {
      return res.status(404).json({
        success: false,
        message: 'Warehouse not found',
      });
    }

    // Check if warehouse has stock, or products that belong there
    const productCount = (await Product.find({ tenant: req.user.tenant, isActive: true, ...inWarehouse(warehouse) })
      .select('quantity warehouseRef warehouseStock location').lean())
      .filter((p) => stockIn(p, warehouse) > 0 || String(p.warehouseRef || '') === String(warehouse._id)).length;

    if (productCount > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete warehouse with ${productCount} products. Transfer products first.`,
      });
    }

    await warehouse.deleteOne();

    res.json({
      success: true,
      message: 'Warehouse deleted successfully',
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to delete warehouse',
      error: error.message,
    });
  }
};

// @desc    Get warehouse statistics
// @route   GET /api/warehouses/:id/stats
// @access  Private
exports.getWarehouseStats = async (req, res) => {
  try {
    const warehouse = await Warehouse.findOne({ _id: req.params.id, tenant: req.user.tenant });

    if (!warehouse) {
      return res.status(404).json({
        success: false,
        message: 'Warehouse not found',
      });
    }

    const products = await productsIn(warehouse, req.user.tenant);

    const categories = new Map();
    for (const p of products) {
      const c = categories.get(p.category) || { _id: p.category, totalQuantity: 0, totalValue: 0, productCount: 0 };
      c.totalQuantity += p.quantity;
      c.totalValue += p.quantity * (p.unitPrice || 0);
      c.productCount += 1;
      categories.set(p.category, c);
    }
    const categoryStock = [...categories.values()].sort((a, b) => b.totalValue - a.totalValue);

    const lowStockProducts = products.filter((p) => p.total <= p.reorderLevel).slice(0, 10)
      .map(({ _id, name, sku, quantity, reorderLevel }) => ({ _id, name, sku, quantity, reorderLevel }));

    // Expiring within 90 days
    const now = Date.now();
    const expiringProducts = products
      .filter((p) => p.expiryDate && new Date(p.expiryDate) >= now && new Date(p.expiryDate) <= now + 90 * 24 * 60 * 60 * 1000)
      .sort((a, b) => new Date(a.expiryDate) - new Date(b.expiryDate)).slice(0, 10)
      .map(({ _id, name, sku, expiryDate, quantity }) => ({ _id, name, sku, expiryDate, quantity }));

    res.json({
      success: true,
      data: {
        categoryStock,
        lowStockProducts,
        expiringProducts,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to fetch warehouse stats',
      error: error.message,
    });
  }
};

// @desc    Get all warehouses for dropdown
// @route   GET /api/warehouses/list
// @access  Private
exports.getWarehouseList = async (req, res) => {
  try {
    const warehouses = await Warehouse.find({ isActive: true, tenant: req.user.tenant })
      .select('code name type isDefault')
      .sort({ isDefault: -1, name: 1 });

    res.json({
      success: true,
      data: warehouses,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to fetch warehouse list',
      error: error.message,
    });
  }
};
