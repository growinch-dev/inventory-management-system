/** GrowInch super admin: plans, requests and the subscription of every organization. */
const Plan = require('../models/Plan');
const Tenant = require('../models/Tenant');
const { Subscription } = require('../models/Subscription');
const subs = require('../services/subscriptionService');
const gateway = require('../services/paymentGateway');
const { isCountry } = require('../config/countries');
const httpError = require('../utils/httpError');

const wholeNumber = (value, max, label) => {
  const n = Number(value);
  if (value === '' || value === null || !Number.isInteger(n) || n < 0 || n > max) throw httpError(400, `${label} must be a whole number from 0 (no limit) to ${max}`);
  return n;
};

/** Checked plan fields of a request (only the ones that were sent). */
const planFields = (body = {}) => {
  const out = {};
  if (body.name !== undefined) {
    out.name = String(body.name || '').trim();
    if (!out.name) throw httpError(400, 'Plan name is required');
  }
  if (body.maxUsers !== undefined) out.maxUsers = wholeNumber(body.maxUsers, 1000, 'Users');
  if (body.maxProducts !== undefined) out.maxProducts = wholeNumber(body.maxProducts, 1000000, 'Products');
  if (body.prices !== undefined) {
    out.prices = {};
    for (const [code, value] of Object.entries(body.prices || {})) {
      if (value === '' || value === null) continue; // no price = contact GrowInch
      const n = Number(value);
      if (!isCountry(code)) throw httpError(400, `Unknown country ${code}`);
      if (!Number.isFinite(n) || n < 0) throw httpError(400, `The price for ${code} must be 0 or more`);
      out.prices[code.toUpperCase()] = Math.round(n * 100) / 100;
    }
  }
  if (body.features !== undefined) {
    if (!Array.isArray(body.features)) throw httpError(400, 'Features must be a list');
    out.features = body.features.map((f) => String(f).trim().slice(0, 150)).filter(Boolean).slice(0, 15);
  }
  if (typeof body.recommended === 'boolean') out.recommended = body.recommended;
  if (typeof body.isActive === 'boolean') out.isActive = body.isActive;
  return out;
};

const onlyOneRecommended = async (plan) => {
  if (plan.recommended) await Plan.updateMany({ _id: { $ne: plan._id } }, { $set: { recommended: false } });
};

// @route   GET /api/admin/plans   (hidden plans too, with how many organizations have each)
exports.getPlans = async (req, res, next) => {
  try {
    const plans = await subs.listPlans({ all: true });
    const tenants = await Tenant.find({ parentTenant: null }).select('subscription').lean();
    const using = {};
    for (const t of tenants) if (subs.stateOf(t.subscription) === 'active') using[t.subscription.plan] = (using[t.subscription.plan] || 0) + 1;
    res.status(200).json({ success: true, data: plans.map(({ _id, ...p }) => ({ id: _id, ...p, organizations: using[p.key] || 0 })) });
  } catch (error) {
    next(error);
  }
};

// @route   POST /api/admin/plans
exports.createPlan = async (req, res, next) => {
  try {
    await Plan.ensureDefaults();
    const fields = planFields(req.body);
    if (!fields.name) throw httpError(400, 'Plan name is required');
    const base = fields.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'plan';
    let key = base;
    // the old built-in plan names have their own limits in the Tenant model
    for (let n = 2; ['free', 'starter', 'pro', 'enterprise', 'none'].includes(key) || (await Plan.exists({ key })); n++) key = `${base}-${n}`;
    const last = await Plan.findOne({}).sort({ sortOrder: -1 }).lean();
    const plan = await Plan.create({ ...fields, key, sortOrder: (last?.sortOrder || 0) + 1 });
    await onlyOneRecommended(plan);
    res.status(201).json({ success: true, data: { id: plan._id }, message: `${plan.name} added` });
  } catch (error) {
    next(error);
  }
};

// @route   PUT /api/admin/plans/:id   { ...fields, applyToExisting?: bool }
exports.updatePlan = async (req, res, next) => {
  try {
    const plan = await Plan.findById(req.params.id);
    if (!plan) throw httpError(404, 'Plan not found');
    Object.assign(plan, planFields(req.body));
    await plan.save();
    await onlyOneRecommended(plan);
    const changed = req.body?.applyToExisting === true ? await subs.applyLimits(plan) : 0;
    res.status(200).json({ success: true, message: `${plan.name} saved${changed ? `, new limits applied to ${changed} organization${changed === 1 ? '' : 's'}` : ''}` });
  } catch (error) {
    next(error);
  }
};

// @route   GET /api/admin/subscriptions   -> { pending, recent }
exports.getSubscriptions = async (req, res, next) => {
  try {
    const [pending, recent] = await Promise.all([
      Subscription.find({ status: 'pending' }).sort({ createdAt: 1 }).lean(),
      Subscription.find({ status: { $nin: ['pending', 'awaiting_payment'] } }).sort({ createdAt: -1 }).limit(100).lean(),
    ]);
    const ids = [...new Set([...pending, ...recent].map((r) => String(r.tenant)))];
    const tenants = Object.fromEntries((await Tenant.find({ _id: { $in: ids } }).select('name email phone countryCode').lean()).map((t) => [String(t._id), t]));
    const row = (r) => {
      const t = tenants[String(r.tenant)];
      return {
        id: r._id, tenant: r.tenant, organization: t?.name || '(removed)', email: t?.email, phone: t?.phone, countryCode: t?.countryCode || 'IN',
        planName: r.planName || r.plan, previousPlan: r.previousPlan, status: r.status, method: r.method, currency: r.currency, amount: r.amount ?? null,
        taxAmount: r.taxAmount || 0, startsAt: r.startDate || null, endsAt: r.endDate || null, paymentId: r.razorpay?.paymentId, note: r.note, createdAt: r.createdAt,
      };
    };
    res.status(200).json({ success: true, data: { pending: pending.map(row), recent: recent.map(row) } });
  } catch (error) {
    next(error);
  }
};

// @route   POST /api/admin/subscriptions/:id/approve | /reject   { note? }
const decide = (approve) => async (req, res, next) => {
  try {
    await subs.decideRequest(req.params.id, approve, req.user, req.body?.note);
    res.status(200).json({ success: true, message: approve ? 'Approved. The plan is active for one year.' : 'Request declined' });
  } catch (error) {
    next(error);
  }
};
exports.approve = decide(true);
exports.reject = decide(false);

// @route   GET | PUT | DELETE /api/admin/payment-gateway   { keyId, keySecret, webhookSecret }   (secrets are never returned)
exports.paymentGateway = async (req, res, next) => {
  try {
    if (req.method === 'PUT') await gateway.save(req.body, req.user);
    if (req.method === 'DELETE') await gateway.remove();
    const message = { PUT: 'Razorpay connected', DELETE: 'Razorpay keys removed' }[req.method];
    res.status(200).json({ success: true, data: await gateway.status(), message });
  } catch (error) {
    next(error);
  }
};

// @route   PUT    /api/admin/tenants/:id/subscription   { planId, startDate, endDate|null, amount?, note? }   give or change a plan
// @route   DELETE /api/admin/tenants/:id/subscription?mode=stop|remove|require
//          stop = data becomes read-only; remove = the organization works without a plan;
//          require = modules stay locked until it subscribes
exports.setTenantSubscription = async (req, res, next) => {
  try {
    if (req.method === 'DELETE' && req.query.mode === 'require') {
      await subs.requirePlan(req.params.id);
      return res.status(200).json({ success: true, message: 'The organization must now choose a plan' });
    }
    if (req.method === 'DELETE') {
      const stop = req.query.mode !== 'remove';
      await subs.endPlan(req.params.id, { required: stop });
      return res.status(200).json({ success: true, message: stop ? 'Plan stopped' : 'The organization now works without a plan' });
    }
    const { planId, startDate, endDate, amount, note } = req.body || {};
    const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
    if (!isDay(startDate)) throw httpError(400, 'Choose a start date');
    if (endDate && !isDay(endDate)) throw httpError(400, 'End date is not valid');
    if (endDate && endDate < startDate) throw httpError(400, 'The end date is before the start date');
    const paid = amount === '' || amount === null || amount === undefined ? undefined : Number(amount);
    if (paid !== undefined && !(paid >= 0)) throw httpError(400, 'Amount must be 0 or more');
    const tz = process.env.LICENSE_TZ_OFFSET || '+05:30'; // whole days, like the licence period
    await subs.assignPlan(req.params.id, {
      planId,
      amount: paid,
      note: note ? String(note).slice(0, 300) : undefined,
      from: new Date(`${startDate}T00:00:00${tz}`),
      to: endDate ? new Date(`${endDate}T23:59:59.999${tz}`) : null,
    }, req.user);
    return res.status(200).json({ success: true, message: 'Subscription saved' });
  } catch (error) {
    return next(error);
  }
};
