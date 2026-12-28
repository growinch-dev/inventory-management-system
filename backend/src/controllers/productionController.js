const Production = require('../models/Production');
const Product = require('../models/Product');
const StockMovement = require('../models/StockMovement');
const { containsText } = require('../utils/search');
const { changeStock } = require('../services/stockService');
const { isFutureDay } = require('../utils/dates');

// Map friendly shift values coming from the UI to the model's enum.
const SHIFT_MAP = {
  day: 'morning',
  morning: 'morning',
  general: 'afternoon',
  afternoon: 'afternoon',
  night: 'night',
};

// Map UI status values to the model's enum.
const STATUS_MAP = {
  planned: 'planned',
  inprogress: 'in_progress',
  in_progress: 'in_progress',
  completed: 'completed',
  cancelled: 'cancelled',
};

// @desc    Get all production entries
// @route   GET /api/production
exports.getProductions = async (req, res, next) => {
  try {
    const { page = 1, limit = 20, search, status, sortBy = 'productionDate', order = 'desc' } = req.query;

    const query = { tenant: req.user.tenant };

    if (status) {
      query.status = STATUS_MAP[String(status).toLowerCase()] || status;
    }

    if (search) {
      query.$or = [
        { productionNumber: containsText(search) },
        { batchNumber: containsText(search) },
      ];
    }

    const total = await Production.countDocuments(query);
    const productions = await Production.find(query)
      .populate('product', 'name sku bottleSize')
      .sort({ [sortBy]: order === 'desc' ? -1 : 1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    res.status(200).json({
      success: true,
      count: productions.length,
      total,
      totalPages: Math.ceil(total / limit),
      currentPage: parseInt(page),
      data: productions,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single production entry
// @route   GET /api/production/:id
exports.getProduction = async (req, res, next) => {
  try {
    const production = await Production.findOne({
      _id: req.params.id,
      tenant: req.user.tenant,
    })
      .populate('product', 'name sku bottleSize')
      .populate('materialsConsumed.material', 'name sku unit')
      .populate('createdBy', 'name');

    if (!production) {
      return res.status(404).json({
        success: false,
        message: 'Production entry not found',
      });
    }

    res.status(200).json({
      success: true,
      data: production,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create production entry
// @route   POST /api/production
exports.createProduction = async (req, res, next) => {
  try {
    const body = req.body || {};

    // Accept both model-style and UI-style field names.
    const shiftKey = String(body.shift || '').toLowerCase();
    const materials = (body.materialsConsumed || []).map((m) => ({
      material: m.material || m.materialId,
      quantityUsed: Number(m.quantityUsed ?? m.quantity) || 0,
      unit: m.unit || 'PCS',
      cost: Number(m.cost) || 0,
    })).filter((m) => m.material);

    const payload = {
      tenant: req.user.tenant,
      createdBy: req.user.id,
      productionDate: body.productionDate || Date.now(),
      shift: SHIFT_MAP[shiftKey] || 'morning',
      product: body.product || body.productId,
      // batchNumber is required by the model; auto-generate when left blank.
      batchNumber: body.batchNumber?.trim() || `AUTO-${Date.now()}`,
      plannedQuantity: Number(body.plannedQuantity) || 0,
      producedQuantity: Number(body.producedQuantity) || 0,
      rejectedQuantity: Number(body.rejectedQuantity) || 0,
      materialsConsumed: materials,
      notes: body.notes || body.remarks,
      status: STATUS_MAP[String(body.status || '').toLowerCase()] || 'completed',
    };

    if (!payload.product) {
      return res.status(400).json({
        success: false,
        message: 'Product is required',
      });
    }

    if (isFutureDay(payload.productionDate)) {
      return res.status(400).json({ success: false, message: 'Production date cannot be in the future' });
    }

    const tenant = req.user.tenant;
    const finished = await Product.findOne({ _id: payload.product, tenant });
    if (!finished) return res.status(400).json({ success: false, message: 'Product not found' });
    if (payload.rejectedQuantity > payload.producedQuantity) {
      return res.status(400).json({ success: false, message: 'Rejected quantity cannot be more than the produced quantity' });
    }

    // A completed production moves stock: raw materials out, good units in.
    const completed = payload.status === 'completed';
    const used = completed ? payload.materialsConsumed.filter((m) => m.quantityUsed > 0) : [];
    const matDocs = {};
    for (const m of used) {
      const mat = await Product.findOne({ _id: m.material, tenant });
      if (!mat) return res.status(400).json({ success: false, message: 'Raw material not found' });
      const need = used.filter((x) => String(x.material) === String(m.material)).reduce((n, x) => n + x.quantityUsed, 0);
      if (mat.quantity < need) {
        return res.status(400).json({ success: false, message: `Not enough ${mat.name}. In stock: ${mat.quantity}, needed: ${need}` });
      }
      matDocs[String(m.material)] = mat;
    }

    // goodQuantity is derived in the model's pre-save hook.
    const production = await Production.create(payload);

    if (completed) {
      const done = []; // stock changes made so far, undone if a later one fails
      try {
        for (const m of used) {
          const after = (await changeStock({ tenant, product: m.material, quantity: -m.quantityUsed }))?.product;
          if (!after) throw Object.assign(new Error(`Not enough ${matDocs[String(m.material)].name} in stock`), { statusCode: 400 });
          done.push([m.material, m.quantityUsed]);
          await StockMovement.create({
            product: m.material, type: 'out', quantity: m.quantityUsed,
            previousQuantity: after.quantity + m.quantityUsed, newQuantity: after.quantity,
            reason: 'production', reference: production.batchNumber,
            referenceType: 'production', referenceId: production._id, referenceModel: 'Production',
            warehouse: after.location?.warehouse || 'Main',
            notes: `Used in production of ${finished.name}`, performedBy: req.user.id, tenant,
          });
        }
        if (production.goodQuantity > 0) {
          const { product: after } = await changeStock({ tenant, product: finished._id, quantity: production.goodQuantity });
          done.push([finished._id, -production.goodQuantity]);
          await StockMovement.create({
            product: finished._id, type: 'in', quantity: production.goodQuantity,
            previousQuantity: after.quantity - production.goodQuantity, newQuantity: after.quantity,
            reason: 'production', reference: production.batchNumber,
            referenceType: 'production', referenceId: production._id, referenceModel: 'Production',
            warehouse: after.location?.warehouse || 'Main',
            notes: `Produced ${production.goodQuantity} (rejected ${production.rejectedQuantity || 0})`, performedBy: req.user.id, tenant,
          });
        }
      } catch (err) {
        for (const [id, qty] of done) await changeStock({ tenant, product: id, quantity: qty });
        await StockMovement.deleteMany({ referenceId: production._id, tenant });
        await Production.deleteOne({ _id: production._id });
        if (err.statusCode === 400) return res.status(400).json({ success: false, message: err.message });
        throw err;
      }
    }

    res.status(201).json({
      success: true,
      data: production,
    });
  } catch (error) {
    next(error);
  }
};
