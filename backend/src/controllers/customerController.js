const Customer = require('../models/Customer');
const Invoice = require('../models/Invoice');
const { containsText } = require('../utils/search');
const { countryForTenant } = require('../services/countryService');

/** The Customer and Vendor forms send address / city / state / pincode flat; they are stored in billingAddress. */
const ADDR = { address: 'street', street: 'street', city: 'city', state: 'state', pincode: 'pincode', country: 'country' };
function normalizeAddress(body) {
  if (!body || typeof body !== 'object') return body;
  const flat = Object.keys(ADDR).filter((k) => typeof body[k] === 'string');
  if (flat.length) {
    body.billingAddress = { ...(body.billingAddress || {}) };
    for (const k of flat) { if (body.billingAddress[ADDR[k]] === undefined) body.billingAddress[ADDR[k]] = body[k].trim(); delete body[k]; }
  }
  delete body.tenant;
  return body;
}

// @desc    Get all customers
// @route   GET /api/customers
exports.getCustomers = async (req, res, next) => {
  try {
    const { page = 1, limit = 20, search, customerType, isVendor, sortBy = 'name', order = 'asc' } = req.query;

    const query = { isActive: true, tenant: req.user.tenant };

    // Filter by vendor status: 'true' for vendors only, 'false' for customers only
    if (isVendor === 'true') {
      query.isVendor = true;
    } else if (isVendor === 'false') {
      query.isVendor = { $ne: true }; // Excludes vendors (treats undefined/null as non-vendor)
    }

    if (customerType) {
      query.customerType = customerType;
    }

    if (search) {
      query.$or = [
        { name: containsText(search) },
        { email: containsText(search) },
        { phone: containsText(search) },
      ];
    }

    const total = await Customer.countDocuments(query);
    const customers = await Customer.find(query)
      .sort({ [sortBy]: order === 'desc' ? -1 : 1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .lean();

    // Invoice count / billed total per customer (invoices store the customer by name).
    const invoiceStats = await Invoice.aggregate([
      {
        $match: {
          tenant: req.user.tenant,
          'customer.name': { $in: customers.map((c) => c.name) },
          status: { $ne: 'cancelled' },
        },
      },
      { $group: { _id: '$customer.name', totalInvoices: { $sum: 1 }, totalBilled: { $sum: '$grandTotal' } } },
    ]);
    const statsByName = new Map(invoiceStats.map((s) => [s._id, s]));
    customers.forEach((c) => {
      const s = statsByName.get(c.name);
      c.totalInvoices = s?.totalInvoices || 0;
      c.totalBilled = Math.round((s?.totalBilled || 0) * 100) / 100;
    });

    res.status(200).json({
      success: true,
      count: customers.length,
      total,
      totalPages: Math.ceil(total / limit),
      currentPage: parseInt(page),
      data: customers,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single customer
// @route   GET /api/customers/:id
exports.getCustomer = async (req, res, next) => {
  try {
    const customer = await Customer.findOne({ _id: req.params.id, tenant: req.user.tenant });

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found',
      });
    }

    // Get invoices for this customer
    const invoices = await Invoice.find({ 'customer.name': customer.name, tenant: req.user.tenant })
      .select('invoiceNumber invoiceDate grandTotal status')
      .sort({ invoiceDate: -1 })
      .limit(10);

    res.status(200).json({
      success: true,
      data: {
        ...customer.toObject(),
        recentInvoices: invoices,
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create customer
// @route   POST /api/customers
exports.createCustomer = async (req, res, next) => {
  try {
    normalizeAddress(req.body);
    req.body.createdBy = req.user.id;
    req.body.tenant = req.user.tenant;
    if (req.body.billingAddress && !req.body.billingAddress.country) {
      req.body.billingAddress.country = (await countryForTenant(req.user.tenant)).name;
    }

    const customer = await Customer.create(req.body);

    res.status(201).json({
      success: true,
      data: customer,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update customer
// @route   PUT /api/customers/:id
exports.updateCustomer = async (req, res, next) => {
  try {
    normalizeAddress(req.body);
    const customer = await Customer.findOneAndUpdate(
      { _id: req.params.id, tenant: req.user.tenant },
      req.body,
      {
        new: true,
        runValidators: true,
      }
    );

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found',
      });
    }

    res.status(200).json({
      success: true,
      data: customer,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete customer (soft delete)
// @route   DELETE /api/customers/:id
exports.deleteCustomer = async (req, res, next) => {
  try {
    const customer = await Customer.findOne({ _id: req.params.id, tenant: req.user.tenant });

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: 'Customer not found',
      });
    }

    customer.isActive = false;
    await customer.save();

    res.status(200).json({
      success: true,
      message: 'Customer deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};
