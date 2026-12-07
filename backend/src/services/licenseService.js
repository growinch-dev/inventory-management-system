/**
 * GrowInch Inventory licensing (offline, signature based).
 *
 * Licence key:  GI1.<base64url(JSON details)>.<base64url(Ed25519 signature)>
 * Details:      { v, id, customer, email, machineId, issued, expires, maxUsers, plan, notes }
 *               machineId "ANY" = not tied to one computer; expires null = lifetime.
 *
 * Keys are created by the GrowInch License Generator (private key). This server only
 * verifies them with the public key, so a key cannot be forged or edited.
 * Enforcement is on only when LICENSE_REQUIRED=true (client installations).
 */
const crypto = require('crypto');
const os = require('os');
const { execSync } = require('child_process');
const mongoose = require('mongoose');
const PUBLIC_KEY = require('../config/licensePublicKey');

const PREFIX = 'GI1';

// ---- storage (one document in "systemsettings") ----------------------------
const SystemSetting = mongoose.models.SystemSetting || mongoose.model(
  'SystemSetting',
  new mongoose.Schema({ _id: String, value: mongoose.Schema.Types.Mixed }, { timestamps: true, strict: false }),
  'systemsettings'
);

// ---- machine id ---------------------------------------------------------
let machineIdCache;
function readWindowsMachineGuid() {
  try {
    const out = execSync('reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid', {
      stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, timeout: 5000,
    }).toString();
    const m = out.match(/MachineGuid\s+REG_SZ\s+([0-9a-f-]+)/i);
    return m ? m[1].toLowerCase() : null;
  } catch {
    return null;
  }
}
/** Stable id of this computer, e.g. "7F3A-91C2-0B5D-44E8". */
function getMachineId() {
  if (machineIdCache) return machineIdCache;
  const source = (process.platform === 'win32' && readWindowsMachineGuid())
    || `${os.hostname()}|${os.cpus()[0]?.model || ''}|${os.platform()}`;
  const hex = crypto.createHash('sha256').update(`growinch:${source}`).digest('hex').slice(0, 16).toUpperCase();
  machineIdCache = hex.match(/.{4}/g).join('-');
  return machineIdCache;
}

// ---- verify ---------------------------------------------------------------
const b64urlDecode = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

/** Returns { valid, reason, details }. Never throws. */
function verifyKey(rawKey) {
  const key = String(rawKey || '').replace(/\s+/g, '');
  const parts = key.split('.');
  if (parts.length !== 3 || parts[0] !== PREFIX) {
    return { valid: false, reason: 'This is not a GrowInch licence key. Paste the whole key, starting with GI1.' };
  }
  let details;
  try {
    const ok = crypto.verify(null, Buffer.from(`${parts[0]}.${parts[1]}`), PUBLIC_KEY, b64urlDecode(parts[2]));
    if (!ok) return { valid: false, reason: 'The licence key is not genuine or was changed.' };
    details = JSON.parse(b64urlDecode(parts[1]).toString('utf8'));
  } catch {
    return { valid: false, reason: 'The licence key is damaged. Copy it again from the licence file or email.' };
  }
  if (details.machineId && details.machineId !== 'ANY' && details.machineId !== getMachineId()) {
    return { valid: false, details, reason: `This licence is for another computer (${details.machineId}). This computer's ID is ${getMachineId()}.` };
  }
  if (details.expires && new Date(details.expires).getTime() < Date.now()) {
    return { valid: false, details, reason: `This licence expired on ${new Date(details.expires).toLocaleDateString('en-IN')}.` };
  }
  return { valid: true, details };
}

// ---- current licence (cached) ---------------------------------------------
let cache = { at: 0, status: null };
const CACHE_MS = 60 * 1000;

const isRequired = () => String(process.env.LICENSE_REQUIRED || '').toLowerCase() === 'true';

async function getStatus({ fresh = false } = {}) {
  if (!fresh && cache.status && Date.now() - cache.at < CACHE_MS) return cache.status;
  const doc = await SystemSetting.findById('license').lean().catch(() => null);
  let status;
  if (!doc?.value?.key) {
    status = { active: false, required: isRequired(), reason: 'No licence has been activated on this server yet.' };
  } else {
    const r = verifyKey(doc.value.key);
    const d = r.details || {};
    const daysLeft = d.expires ? Math.ceil((new Date(d.expires) - Date.now()) / 86400000) : null;
    status = {
      active: r.valid,
      required: isRequired(),
      reason: r.valid ? undefined : r.reason,
      licenseId: d.id,
      customer: d.customer,
      expires: d.expires || null,
      daysLeft,
      maxUsers: d.maxUsers || 0,
      plan: d.plan,
      activatedAt: doc.value.activatedAt,
    };
  }
  status.machineId = getMachineId();
  cache = { at: Date.now(), status };
  return status;
}

async function activate(rawKey) {
  const r = verifyKey(rawKey);
  if (!r.valid) return { ok: false, reason: r.reason };
  await SystemSetting.findByIdAndUpdate(
    'license',
    { value: { key: String(rawKey).replace(/\s+/g, ''), activatedAt: new Date(), licenseId: r.details.id } },
    { upsert: true }
  );
  cache = { at: 0, status: null };
  return { ok: true, status: await getStatus({ fresh: true }) };
}

/** Express middleware: block the API until a valid licence is active (when required). */
function requireLicense(req, res, next) {
  if (!isRequired()) return next();
  const p = req.path;
  if (!p.startsWith('/api/') || p === '/api/health' || p.startsWith('/api/license')) return next();
  getStatus()
    .then((s) => {
      if (s.active) return next();
      res.status(403).json({ success: false, code: 'LICENSE_REQUIRED', message: s.reason || 'A valid GrowInch licence is required.' });
    })
    .catch(next);
}

/** Throws when adding another user would exceed the licensed user count. */
async function assertUserSlot() {
  if (!isRequired()) return;
  const s = await getStatus();
  if (!s.active || !s.maxUsers) return;
  const User = mongoose.model('User');
  const count = await User.countDocuments({ role: { $ne: 'super_admin' }, isActive: { $ne: false } });
  if (count >= s.maxUsers) {
    const err = new Error(`Your GrowInch licence allows ${s.maxUsers} users. Deactivate a user or contact GrowInch to add more.`);
    err.statusCode = 403;
    throw err;
  }
}

module.exports = { getMachineId, verifyKey, getStatus, activate, requireLicense, assertUserSlot, isRequired };
