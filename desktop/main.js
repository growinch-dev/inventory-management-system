// GrowInch desktop app: a window onto the GrowInch server (local laptop or office server).
const { app, BrowserWindow, Menu, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

const DEFAULT_SERVER = 'http://localhost:8080';

// Own settings folder (%APPDATA%\GrowInch Inventory) so it never mixes with other GrowInch apps.
app.setPath('userData', process.env.GROWINCH_USER_DATA || path.join(app.getPath('appData'), 'GrowInch Inventory'));
const configFile = () => path.join(app.getPath('userData'), 'config.json');

function readConfig() {
  try {
    return { serverUrl: DEFAULT_SERVER, ...JSON.parse(fs.readFileSync(configFile(), 'utf8')) };
  } catch {
    return { serverUrl: DEFAULT_SERVER, firstRun: true };
  }
}
function saveConfig(cfg) {
  fs.mkdirSync(path.dirname(configFile()), { recursive: true });
  fs.writeFileSync(configFile(), JSON.stringify({ serverUrl: cfg.serverUrl }, null, 2));
}

// "192.168.0.10" -> "http://192.168.0.10:8080"; trims trailing slashes.
function normalizeUrl(input) {
  let u = String(input || '').trim();
  if (!u) return DEFAULT_SERVER;
  if (!/^https?:\/\//i.test(u)) u = `http://${u}`;
  const parsed = new URL(u);
  if (!parsed.port && parsed.protocol === 'http:' && !/:\d+$/.test(u.replace(/\/+$/, ''))) parsed.port = '8080';
  return parsed.origin;
}

async function checkServer(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetch(`${url}/api/health`, { signal: ctrl.signal });
    const json = await res.json();
    return { ok: res.ok && json.success !== false };
  } catch (e) {
    return { ok: false, error: e.name === 'AbortError' ? 'No answer from the server (timed out)' : e.message };
  } finally {
    clearTimeout(t);
  }
}

let win;

function showConnectPage(reason) {
  const cfg = readConfig();
  win.loadFile(path.join(__dirname, 'connect.html'), {
    query: { server: cfg.serverUrl, reason: reason || '', first: cfg.firstRun ? '1' : '' },
  });
}

async function openApp() {
  const cfg = readConfig();
  if (cfg.firstRun) return showConnectPage();
  const status = await checkServer(cfg.serverUrl);
  if (!status.ok) return showConnectPage(status.error || 'The server is not responding');
  win.loadURL(cfg.serverUrl);
}

// The File/View/Help menu is for GrowInch super admins only; other users see no menu bar.
let superAdminMenu = null;

function buildMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        { label: 'Server settings…', click: () => showConnectPage() },
        { label: 'Reload', accelerator: 'F5', click: () => openApp() },
        { type: 'separator' },
        { role: 'quit', label: 'Exit' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'About GrowInch',
          click: () => dialog.showMessageBox(win, {
            type: 'info', title: 'About GrowInch',
            message: `GrowInch Inventory ${app.getVersion()}`,
            detail: `Server: ${readConfig().serverUrl}\n\nGrowInch – inventory, production and sales management.`,
          }),
        },
        { label: 'Developer tools', accelerator: 'Ctrl+Shift+I', click: () => win.webContents.toggleDevTools() },
      ],
    },
  ];
  // Shown only while a super admin is signed in (see 'growinch:role' below).
  superAdminMenu = Menu.buildFromTemplate(template);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 640,
    title: 'GrowInch Inventory',
    icon: path.join(__dirname, 'build', 'icon.png'),
    backgroundColor: '#FFFFFF',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.setMenu(null); // no menu bar until a super admin signs in
  global.growinchMenuShown = false;
  win.once('ready-to-show', () => { win.maximize(); win.show(); });

  // Keyboard shortcuts that work without the menu: F5 reload, Ctrl+Shift+S server settings (support).
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F5') { event.preventDefault(); openApp(); }
    if (input.control && input.shift && input.key.toLowerCase() === 's') { event.preventDefault(); showConnectPage(); }
  });
  // Windows focus fix: after a file picker or message box closes, the window is active but the
  // page has no keyboard focus, so text boxes can't be clicked or typed into. Give it back.
  win.on('focus', () => { if (!win.webContents.isDestroyed()) win.webContents.focus(); });

  // Links to other sites (e.g. help pages) open in the normal browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    const server = readConfig().serverUrl;
    if (url.startsWith(server) || url.startsWith('blob:') || url.startsWith('data:')) return { action: 'allow' };
    shell.openExternal(url);
    return { action: 'deny' };
  });

  // If the server goes away while working, show the connect page instead of a blank screen.
  win.webContents.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
    if (isMainFrame && !url.startsWith('file:') && code !== -3) showConnectPage(`Could not load the app (${desc})`);
  });

  openApp();
}

// IPC used by connect.html (exposed safely through preload.js)
ipcMain.handle('growinch:test', async (_e, url) => {
  try {
    const u = normalizeUrl(url);
    return { url: u, ...(await checkServer(u)) };
  } catch {
    return { ok: false, error: 'That is not a valid address' };
  }
});
ipcMain.handle('growinch:save', async (_e, url) => {
  const u = normalizeUrl(url);
  saveConfig({ serverUrl: u });
  await openApp();
  return u;
});
ipcMain.handle('growinch:retry', () => openApp());
// The web app reports who is signed in: show the menu bar only for super admins.
ipcMain.on('growinch:role', (_e, role) => {
  if (!win || win.isDestroyed()) return;
  if (role === 'super_admin' && superAdminMenu) {
    win.setMenu(superAdminMenu);
    win.setMenuBarVisibility(true);
    global.growinchMenuShown = true;
  } else {
    win.setMenu(null);
    global.growinchMenuShown = false;
  }
});
// Give keyboard focus back to the page after a native dialog (see preload.js).
ipcMain.on('growinch:refocus', () => {
  if (!win || win.isDestroyed()) return;
  win.blur();
  win.focus();
  win.webContents.focus();
});

// Only one GrowInch window at a time
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  app.whenReady().then(() => {
    app.setAppUserModelId('com.growinch.inventory');
    Menu.setApplicationMenu(null);
    buildMenu();
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
