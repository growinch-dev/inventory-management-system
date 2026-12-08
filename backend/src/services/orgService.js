/**
 * Organizations and sub-organizations.
 *
 * A sub-organization is a separate business of the same client (for example a
 * second factory or shop). It is its own tenant, so its products, stock,
 * invoices and reports are completely separate. It points to the main company
 * with `parentTenant`. The main company's admin can switch into it from the
 * "Viewing" box at the top of the app.
 */
const Tenant = require('../models/Tenant');
const User = require('../models/User');
const Category = require('../models/Category');
const Warehouse = require('../models/Warehouse');

const slugify = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .substring(0, 50);

const uniqueSlug = async (base) => {
  const b = slugify(base) || 'org';
  let slug = b;
  for (let n = 2; await Tenant.exists({ slug }); n++) slug = `${b}-${n}`;
  return slug;
};

// info@abc.com -> info+second-unit@abc.com (unique, still reaches the same mailbox)
const uniqueEmail = async (parentEmail, slug) => {
  const [local, domain] = String(parentEmail || 'org@growinch.local').toLowerCase().split('@');
  let email = `${local}+${slug}@${domain || 'growinch.local'}`;
  for (let n = 2; await Tenant.exists({ email }); n++) email = `${local}+${slug}-${n}@${domain || 'growinch.local'}`;
  return email;
};

const err = (status, message, code) => Object.assign(new Error(message), { status, code });

/** Main company id for a tenant (itself, or its parent). */
const mainTenantId = (tenant) => String(tenant.parentTenant || tenant._id);

/** Main company + its sub-organizations. */
const listFamily = async (mainId) => {
  const main = await Tenant.findById(mainId).select('name slug email isActive subOrgLimit parentTenant createdAt').lean();
  if (!main) return null;
  const subs = await Tenant.find({ parentTenant: main._id })
    .select('name slug email phone gstNumber address isActive createdAt')
    .sort({ createdAt: 1 })
    .lean();
  return { main, subs };
};

/**
 * Creates a sub-organization under `parentId`.
 * @param {object} opts { name, email, phone, gstNumber, address, enforceLimit }
 */
const createSubOrganization = async (parentId, { name, email, phone, gstNumber, address, enforceLimit = true } = {}) => {
  const parent = await Tenant.findById(parentId);
  if (!parent) throw err(404, 'Main organization not found');
  if (parent.parentTenant) throw err(400, 'A sub-organization cannot have its own sub-organizations');
  if (!String(name || '').trim()) throw err(400, 'Name is required');

  const existing = await Tenant.countDocuments({ parentTenant: parent._id });
  if (enforceLimit && existing >= (parent.subOrgLimit || 0)) {
    throw err(
      403,
      parent.subOrgLimit
        ? `Your plan allows ${parent.subOrgLimit} sub-organization${parent.subOrgLimit > 1 ? 's' : ''}. Contact GrowInch to add more.`
        : 'Sub-organizations are not enabled for your company. Contact GrowInch.',
      'SUB_ORG_LIMIT'
    );
  }

  const slug = await uniqueSlug(name);
  const sub = new Tenant({
    name: String(name).trim(),
    slug,
    email: email ? String(email).toLowerCase().trim() : await uniqueEmail(parent.email, slug),
    phone: phone || parent.phone,
    gstNumber: gstNumber || '',
    address: address || parent.address,
    businessType: parent.businessType,
    countryCode: parent.countryCode || 'IN',
    settings: { currency: parent.settings?.currency },
    owner: parent.owner,
    parentTenant: parent._id,
    modules: parent.modules, // same modules as the main company
  });
  // same plan as the main company
  if (parent.subscription?.plan && typeof sub.updateLimitsForPlan === 'function') sub.updateLimitsForPlan(parent.subscription.plan);
  sub.subscription.plan = parent.subscription?.plan || sub.subscription.plan;
  sub.subscription.status = parent.subscription?.status || 'active';
  sub.subscription.trialEndsAt = parent.subscription?.trialEndsAt;
  await sub.save();
  if (sub.slug !== slug) {
    sub.slug = slug;
    await sub.save();
  }

  // Each organization is independent: it starts with no categories (its users add
  // their own) and one Main Warehouse.
  await Warehouse.create({
    tenant: sub._id,
    code: 'MAIN',
    name: 'Main Warehouse',
    type: 'main',
    isDefault: true,
    address: { city: parent.address?.city || 'Main', state: parent.address?.state || 'Tamil Nadu' },
  }).catch(() => {});

  return sub;
};

/**
 * Logins an organization may have (set by GrowInch, default 3), counting every
 * active company login including its admin. Throws a 403-shaped error when full.
 */
const assertUserCapacity = async (tenantId, extra = 1) => {
  if (!tenantId) return;
  const tenant = await Tenant.findById(tenantId).select('userLimit name').lean();
  if (!tenant) return;
  const activeIn = (ids) => User.countDocuments({ tenant: { $in: ids }, role: { $ne: 'super_admin' }, isActive: { $ne: false } });

  // 1. login limit of this organization (set by GrowInch on the Organizations page)
  const limit = Number(tenant.userLimit || 0);
  if (limit && (await activeIn([tenantId])) + extra > limit) {
    throw err(403, `${tenant.name} can have ${limit} login${limit === 1 ? '' : 's'} (set by GrowInch) and all are in use. Switch off an unused login or ask GrowInch for more.`, 'USER_LIMIT');
  }

  // 2. users in the GrowInch licence: counted over the main company and its sub-organizations
  const lic = require('./licenseService');
  const licensed = await lic.licensedUsers(tenantId);
  if (licensed) {
    const holderId = (await lic.getOrgStatus(tenantId)).holderId || String(tenantId);
    const family = [holderId, ...(await Tenant.find({ parentTenant: holderId }).select('_id').lean()).map((t) => String(t._id))];
    if ((await activeIn(family)) + extra > licensed) {
      throw err(403, `Your GrowInch licence allows ${licensed} user${licensed === 1 ? '' : 's'} and all are in use. Switch off an unused login or ask GrowInch for a bigger licence.`, 'LICENSE_USERS');
    }
  }
};

/**
 * Can this organization add another product? (limit set by GrowInch; raw materials not counted)
 * Throws a 403-shaped error when adding is not allowed or the limit is reached.
 */
const assertProductCapacity = async (tenantId, productType, extra = 1) => {
  if (!tenantId || productType === 'raw_material') return;
  const tenant = await Tenant.findById(tenantId).select('productLimit name').lean();
  const limit = Number(tenant?.productLimit || 0);
  if (!limit) return; // no limit
  if (limit < 0) {
    throw err(403, `Adding products is not enabled for ${tenant.name}. Contact GrowInch.`, 'PRODUCT_LIMIT');
  }
  const Product = require('../models/Product');
  const used = await Product.countDocuments({ tenant: tenantId, productType: { $ne: 'raw_material' }, isActive: { $ne: false } });
  if (used + extra > limit) {
    throw err(403, `${tenant.name} can have ${limit} product${limit === 1 ? '' : 's'} (set by GrowInch) and all are used. Remove an unused product or ask GrowInch for more.`, 'PRODUCT_LIMIT');
  }
};

/** Can this (non super admin) user open tenant `targetId`? Admins of a main company can open its subs. */
const canUserOpenTenant = async (user, targetId) => {
  if (!user?.tenant || !targetId) return false;
  if (String(user.tenant) === String(targetId)) return true;
  if (!(user.role === 'admin' || user.isOwner)) return false;
  return !!(await Tenant.exists({ _id: targetId, parentTenant: user.tenant }));
};

module.exports = { createSubOrganization, listFamily, mainTenantId, canUserOpenTenant, uniqueSlug, assertUserCapacity, assertProductCapacity };
