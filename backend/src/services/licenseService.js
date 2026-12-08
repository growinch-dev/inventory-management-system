/**
 * GrowInch Inventory licensing - one licence per ORGANIZATION (offline, signature based).
 *
 * Organization ID: XXXX-XXXX-XXXX-XXXX, derived from the organization's record id.
 *   A sub-organization uses its main company's ID (one licence covers the client).
 * Licence key:     GI2.<base64url(JSON details)>.<base64url(Ed25519 signature)>
 * Details:         { v: 2, id, customer, email, orgId, issued, expires, maxUsers, plan, notes }
 *                  expires null = lifetime; maxUsers 0 = no user limit from the licence.
 *
 * Keys are created by the GrowInch License Generator (private key). This server only
 * verifies them with the public key, so a key cannot be forged or edited, and a key
 * made for one organization does not work for another.
 * Enforcement is on only when LICENSE_REQUIRED=true. The GrowInch super admin is never blocked.
 */
const crypto = require('crypto');
const mongoose = require('../db');
// Automatic tests sign licences with a throwaway key pair; that public key is accepted only
// when NODE_ENV=test (never set on real servers), so the real private key never leaves GrowInch.
const PUBLIC_KEY = process.env.NODE_ENV === 'test' && process.env.TEST_LICENSE_PUBLIC_KEY
  ? process.env.TEST_LICENSE_PUBLIC_KEY.replace(/\\n/g, '\n')
  : require('../config/licensePublicKey');
if (PUBLIC_KEY !== require('../config/licensePublicKey')) console.warn('[licence] TEST MODE: using the test licence key (NODE_ENV=test)');

const PREFIX = 'GI2';

const isRequired = () => String(process.env.LICENSE_REQUIRED || '').toLowerCase() === 'true';

// ---- organization id ---------------------------------------------------------
/** "7F3A-91C2-0B5D-44E8" for an organization record id. */
function orgIdFor(tenantId) {
  const hex = crypto.createHash('sha256').update(`growinch-org:${String(tenantId)}`).digest('hex').slice(0, 16).toUpperCase();
  return hex.match(/.{4}/g).join('-');
}
const normalizeOrgId = (v) => {
  const s = String(v || '').toUpperCase().replace(/[^0-9A-F]/g, '');
  return s.length === 16 ? s.match(/.{4}/g).join('-') : null;
};

/** The organization that holds the licence: the main company of a sub-organization. */
async function licenceHolder(tenantId) {
  const Tenant = mongoose.model('Tenant');
  const t = await Tenant.findById(tenantId).select('name parentTenant license licenseControl').lean();
  if (!t) return null;
  if (t.parentTenant) {
    const main = await Tenant.findById(t.parentTenant).select('name parentTenant license licenseControl').lean();
    if (main) return main;
  }
  return t;
}

// ---- verify ---------------------------------------------------------------
const b64urlDecode = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

/** Returns { valid, reason, details }. Never throws. `orgId` = the organization it must belong to. */
function verifyKey(rawKey, orgId) {
  const key = String(rawKey || '').replace(/\s+/g, '');
  const parts = key.split('.');
  if (parts.length === 3 && parts[0] === 'GI1') {
    return { valid: false, reason: 'This is an old computer licence (GI1). Ask GrowInch for an organization licence key (starts with GI2.).' };
  }
  if (parts.length !== 3 || parts[0] !== PREFIX) {
    return { valid: false, reason: 'This is not a GrowInch licence key. Paste the whole key, starting with GI2.' };
  }
  let details;
  try {
    const ok = crypto.verify(null, Buffer.from(`${parts[0]}.${parts[1]}`), PUBLIC_KEY, b64urlDecode(parts[2]));
    if (!ok) return { valid: false, reason: 'The licence key is not genuine or was changed.' };
    details = JSON.parse(b64urlDecode(parts[1]).toString('utf8'));
  } catch {
    return { valid: false, reason: 'The licence key is damaged. Copy it again from the licence file or email.' };
  }
  if (orgId && normalizeOrgId(details.orgId) !== orgId) {
    return { valid: false, details, reason: `This licence is for another organization (${details.orgId}). This organization's ID is ${orgId}.` };
  }
  if (details.expires && new Date(details.expires).getTime() < Date.now()) {
    return { valid: false, details, reason: `This licence expired on ${new Date(details.expires).toLocaleDateString('en-IN')}.` };
  }
  return { valid: true, details };
}

// ---- status per organization (cached) ------------------------------------------
const cache = new Map(); // tenantId -> { at, status }
const CACHE_MS = 60 * 1000;
const clearCache = () => cache.clear();

/** Licence status of the organization `tenantId` (or of its main company). */
async function getOrgStatus(tenantId, { fresh = false } = {}) {
  const key = String(tenantId || '');
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.status;
  const holder = key ? await licenceHolder(key) : null;
  let status;
  if (!holder) {
    status = { required: isRequired(), active: false, reason: 'No organization.' };
  } else {
    const orgId = orgIdFor(holder._id);
    const lic = holder.license || {};
    const ctl = holder.licenseControl;
    if (ctl) {
      // licence period managed by GrowInch: decides on its own (no key needed)
      const now = Date.now();
      const start = ctl.startsAt ? new Date(ctl.startsAt).getTime() : null;
      const end = ctl.endsAt ? new Date(ctl.endsAt).getTime() : null;
      const fmtD = (t) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
      let reason;
      if (ctl.enabled === false) reason = 'The licence of this organization has been switched off by GrowInch. Contact GrowInch.';
      else if (start && now < start) reason = `The licence of this organization starts on ${fmtD(start)}.`;
      else if (end && now > end) reason = `The licence of this organization expired on ${fmtD(end)}. Contact GrowInch to renew.`;
      status = {
        required: true,
        active: !reason,
        reason,
        managed: true,
        enabled: ctl.enabled !== false,
        orgId,
        organization: holder.name,
        customer: holder.name,
        starts: ctl.startsAt || null,
        expires: ctl.endsAt || null,
        daysLeft: end ? Math.ceil((end - now) / 86400000) : null,
        maxUsers: ctl.maxUsers || 0,
        plan: 'enterprise',
        note: ctl.note || undefined,
        activatedAt: ctl.updatedAt || null,
      };
    } else if (!lic.key) {
      status = { required: isRequired(), active: false, orgId, organization: holder.name, reason: 'No licence has been activated for this organization yet.' };
    } else {
      const r = verifyKey(lic.key, orgId);
      const d = r.details || {};
      status = {
        required: isRequired(),
        active: r.valid,
        reason: r.valid ? undefined : r.reason,
        orgId,
        organization: holder.name,
        licenseId: d.id,
        customer: d.customer,
        expires: d.expires || null,
        daysLeft: d.expires ? Math.ceil((new Date(d.expires) - Date.now()) / 86400000) : null,
        maxUsers: d.maxUsers || 0,
        plan: d.plan,
        activatedAt: lic.activatedAt || null,
      };
    }
    status.holderId = String(holder._id);
  }
  cache.set(key, { at: Date.now(), status });
  return status;
}

/** Activate `rawKey` for the organization `tenantId` (stored on its main company). */
async function activateForOrg(tenantId, rawKey) {
  const holder = await licenceHolder(tenantId);
  if (!holder) return { ok: false, reason: 'Organization not found.' };
  const orgId = orgIdFor(holder._id);
  const r = verifyKey(rawKey, orgId);
  if (!r.valid) return { ok: false, reason: r.reason };
  await mongoose.model('Tenant').updateOne(
    { _id: holder._id },
    { $set: { license: { key: String(rawKey).replace(/\s+/g, ''), activatedAt: new Date(), licenseId: r.details.id } } }
  );
  clearCache();
  return { ok: true, status: await getOrgStatus(tenantId, { fresh: true }) };
}

/** Remove the licence of an organization (super admin). */
/**
 * Super admin: set / remove the licence period of an organization (stored on its main company).
 *   control = { enabled, startsAt, endsAt, maxUsers, note } or null to remove (back to keys)
 */
async function setControlForOrg(tenantId, control, userId) {
  const holder = await licenceHolder(tenantId);
  if (!holder) return { ok: false, reason: 'Organization not found.' };
  const value = control ? { ...control, updatedAt: new Date(), updatedBy: userId ? String(userId) : undefined } : null;
  await mongoose.model('Tenant').updateOne({ _id: holder._id }, { $set: { licenseControl: value } });
  clearCache();
  return { ok: true, status: await getOrgStatus(tenantId, { fresh: true }) };
}

async function removeForOrg(tenantId) {
  const holder = await licenceHolder(tenantId);
  if (!holder) return;
  await mongoose.model('Tenant').updateOne({ _id: holder._id }, { $set: { license: null } });
  clearCache();
}

/** Users allowed by the organization's licence (0 = no licence limit). */
async function licensedUsers(tenantId) {
  const s = await getOrgStatus(tenantId);
  if (!s.required) return 0;
  return s.active ? s.maxUsers || 0 : 0;
}

/** Old global middleware - licensing is now checked per organization in middleware/auth.js. */
function requireLicense(req, res, next) { next(); }
async function assertUserSlot() { /* per organization: services/orgService.assertUserCapacity */ }

module.exports = {
  orgIdFor, normalizeOrgId, verifyKey, getOrgStatus, activateForOrg, removeForOrg, setControlForOrg, licensedUsers,
  isRequired, clearCache, requireLicense, assertUserSlot,
};
