// GrowInch License Generator — signs GrowInch Inventory licence keys with the GrowInch private key.
// Office use only. The private key never leaves this computer.
const { app, BrowserWindow, ipcMain, dialog, clipboard, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

app.setPath('userData', process.env.GROWINCH_USER_DATA || path.join(app.getPath('appData'), 'GrowInch License Generator'));
const KEY_NAME = 'growinch-license-private.pem';
const PREFIX = 'GI2'; // organization licences (GI1 = old per-computer keys)

const dataFile = (name) => path.join(app.getPath('userData'), name);
const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlDecode = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

// ---- private key -----------------------------------------------------------
let privateKey = null;
let keySource = '';
function tryLoadKey(file) {
  try {
    const pem = fs.readFileSync(file, 'utf8');
    const k = crypto.createPrivateKey(pem);
    if (k.asymmetricKeyType !== 'ed25519') return false;
    privateKey = k;
    keySource = file;
    return true;
  } catch {
    return false;
  }
}
function loadKey() {
  const candidates = [
    dataFile(KEY_NAME),
    path.join(path.dirname(app.getPath('exe')), KEY_NAME),
    path.join(__dirname, KEY_NAME),
  ];
  return candidates.some(tryLoadKey);
}
const publicKey = () => crypto.createPublicKey(privateKey);
const keyFingerprint = () =>
  crypto.createHash('sha256').update(publicKey().export({ type: 'spki', format: 'der' })).digest('hex').slice(0, 16).toUpperCase().match(/.{4}/g).join('-');

// ---- history ---------------------------------------------------------------
function readHistory() {
  try { return JSON.parse(fs.readFileSync(dataFile('history.json'), 'utf8')); } catch { return []; }
}
function addHistory(entry) {
  const list = readHistory();
  list.unshift(entry);
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(dataFile('history.json'), JSON.stringify(list, null, 2));
}

// ---- licence ---------------------------------------------------------------
function normalizeOrgId(id) {
  const s = String(id || '').toUpperCase().replace(/[^0-9A-F]/g, '');
  if (s.length !== 16) return null;
  return s.match(/.{4}/g).join('-');
}
function newId() {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `LIC-${ymd}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}
function generate(input) {
  if (!privateKey) throw new Error('Load the GrowInch private key first.');
  const customer = String(input.customer || '').trim();
  if (!customer) throw new Error('Enter the customer (company) name.');
  const orgId = normalizeOrgId(input.orgId);
  if (!orgId) throw new Error('Organization ID must look like 7F3A-91C2-0B5D-44E8 (16 letters/digits).');
  let expires = null;
  if (input.validity !== 'lifetime') {
    const d = input.validity === 'custom' ? new Date(input.expires) : new Date();
    if (input.validity === '1y') d.setFullYear(d.getFullYear() + 1);
    if (input.validity === '2y') d.setFullYear(d.getFullYear() + 2);
    if (input.validity === '3m') d.setMonth(d.getMonth() + 3);
    if (Number.isNaN(d.getTime())) throw new Error('Choose a valid expiry date.');
    d.setHours(23, 59, 59, 0);
    if (d.getTime() < Date.now()) throw new Error('The expiry date is in the past.');
    expires = d.toISOString();
  }
  const maxUsers = Math.max(0, parseInt(input.maxUsers, 10) || 0);
  const details = {
    v: 2,
    id: newId(),
    customer,
    email: String(input.email || '').trim() || undefined,
    orgId,
    issued: new Date().toISOString(),
    expires,
    maxUsers,
    plan: 'enterprise',
    notes: String(input.notes || '').trim() || undefined,
  };
  const body = `${PREFIX}.${b64url(JSON.stringify(details))}`;
  const sig = crypto.sign(null, Buffer.from(body), privateKey);
  const key = `${body}.${b64url(sig)}`;
  addHistory({ ...details, key });
  return { key, details };
}
function check(rawKey) {
  const key = String(rawKey || '').replace(/\s+/g, '');
  const parts = key.split('.');
  if (parts.length !== 3 || (parts[0] !== PREFIX && parts[0] !== 'GI1')) return { ok: false, reason: 'Not a GrowInch licence key (must start with GI2.).' };
  let details;
  try { details = JSON.parse(b64urlDecode(parts[1]).toString('utf8')); } catch { return { ok: false, reason: 'The key is damaged.' }; }
  const genuine = privateKey ? crypto.verify(null, Buffer.from(`${parts[0]}.${parts[1]}`), publicKey(), b64urlDecode(parts[2])) : null;
  const expired = details.expires ? new Date(details.expires).getTime() < Date.now() : false;
  return { ok: true, genuine, expired, details };
}

// ---- window & IPC ----------------------------------------------------------
let win;
// Windows focus fix: after a native file dialog closes the page keeps no keyboard focus,
// so text boxes can't be clicked or typed into. Give focus back to the page.
function refocus() {
  if (!win || win.isDestroyed()) return;
  win.focus();
  win.webContents.focus();
}
function createWindow() {
  win = new BrowserWindow({
    width: 1100, height: 780, minWidth: 900, minHeight: 620,
    title: 'GrowInch License Generator',
    icon: path.join(__dirname, 'build', 'icon.png'),
    backgroundColor: '#FFFFFF',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [{ role: 'reload' }, { type: 'separator' }, { role: 'quit', label: 'Exit' }] },
    { label: 'View', submenu: [{ role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { role: 'toggleDevTools' }] },
  ]));
  win.on('focus', () => { if (!win.webContents.isDestroyed()) win.webContents.focus(); });
  win.loadFile(path.join(__dirname, 'index.html'));
}

ipcMain.handle('lg:state', () => ({
  keyLoaded: !!privateKey,
  keySource,
  fingerprint: privateKey ? keyFingerprint() : null,
  history: readHistory(),
  version: app.getVersion(),
}));
ipcMain.handle('lg:loadKey', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Select growinch-license-private.pem',
    filters: [{ name: 'Private key', extensions: ['pem'] }],
    properties: ['openFile'],
  });
  refocus();
  if (r.canceled || !r.filePaths[0]) return { ok: false };
  if (!tryLoadKey(r.filePaths[0])) return { ok: false, reason: 'That file is not a GrowInch (Ed25519) private key.' };
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.copyFileSync(r.filePaths[0], dataFile(KEY_NAME)); // remember it for next time
  keySource = dataFile(KEY_NAME);
  return { ok: true };
});
ipcMain.handle('lg:generate', (_e, input) => {
  try { return { ok: true, ...generate(input) }; } catch (e) { return { ok: false, reason: e.message }; }
});
ipcMain.handle('lg:check', (_e, key) => check(key));
ipcMain.handle('lg:copy', (_e, text) => { clipboard.writeText(String(text)); return true; });
ipcMain.handle('lg:save', async (_e, { key, details }) => {
  const safe = String(details.customer || 'licence').replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-');
  const r = await dialog.showSaveDialog(win, {
    title: 'Save licence file',
    defaultPath: path.join(app.getPath('documents'), `GrowInch-Licence-${safe}-${details.id}.lic`),
    filters: [{ name: 'GrowInch licence', extensions: ['lic'] }],
  });
  refocus();
  if (r.canceled || !r.filePath) return { ok: false };
  const text = [
    'GrowInch Inventory licence',
    `Licence ID : ${details.id}`,
    `Customer   : ${details.customer}`,
    `Organization ID: ${details.orgId || details.machineId}`,
    `Valid until: ${details.expires ? new Date(details.expires).toLocaleDateString('en-IN') : 'Lifetime'}`,
    `Users      : ${details.maxUsers || 'Unlimited'}`,
    '',
    'How to activate: the organization admin signs in to GrowInch Inventory, opens',
    'the Licence page, clicks "Open .lic file" and chooses this file (or pastes the key below).',
    '',
    key,
    '',
  ].join('\r\n');
  fs.writeFileSync(r.filePath, text);
  return { ok: true, path: r.filePath };
});

app.whenReady().then(() => {
  loadKey();
  createWindow();
});
app.on('window-all-closed', () => app.quit());
