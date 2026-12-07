/**
 * Builds the GrowInch release into an output folder (GrowInch office use).
 *
 *   node tools/build-release.js "F:\GrowInch\inventory final bulid"
 *
 * Output:
 *   1-Server\GrowInch-Server\        ready-to-run server (bundled Node.js, libraries, app screens, scripts)
 *   1-Server\GrowInch-Server-<v>.zip  the same, zipped, to copy to the client laptop
 *   2-App-Installer\GrowInch-Inventory-Setup-<v>.msi
 *   3-GrowInch-Office-Only\GrowInch-License-Generator-Setup-<v>.msi
 *   GrowInch-Hosting-Guide.html
 *
 * Never copies .env files, the licence private key, logs or backups.
 * Prerequisites: frontend built with `npm run build:desktop`, MSIs built in desktop\release
 * and license-generator\release (BUILD-RELEASE.bat does all of this).
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'release'));
const VERSION = require(path.join(ROOT, 'desktop', 'package.json')).version;
const LIVE = path.join(OUT, '1-Server', 'GrowInch-Server'); // unzipped copy (may be in use)
// Build in a staging folder so a server already running from LIVE is never disturbed.
const SERVER = path.join(OUT, '1-Server', '.staging', 'GrowInch-Server');

const step = (m) => console.log(`\n▶ ${m}`);
const rm = (p) => fs.rmSync(p, { recursive: true, force: true });
const mkdir = (p) => fs.mkdirSync(p, { recursive: true });
const copy = (from, to, filter) => fs.cpSync(from, to, { recursive: true, filter });

// Never ship secrets or machine-specific data.
const SECRET = /(^|[\\/])(\.env(\..*)?|.*\.pem|logs|backups|stop\.flag|node_modules)$/i;
const keepEnvExample = (src) => /\.env\.example$/i.test(src);
const safe = (src) => keepEnvExample(src) || !SECRET.test(src);

step(`Output: ${OUT}`);
mkdir(OUT);

step('Server package: backend source');
rm(SERVER);
mkdir(SERVER);
copy(path.join(ROOT, 'backend'), path.join(SERVER, 'backend'), safe);

step('Server package: production libraries (npm ci --omit=dev)');
execSync('npm ci --omit=dev --no-audit --no-fund', { cwd: path.join(SERVER, 'backend'), stdio: 'inherit' });

step('Server package: app screens (frontend/dist-desktop)');
const dist = path.join(ROOT, 'frontend', 'dist-desktop');
if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('Run "npm run build:desktop" in frontend first');
copy(dist, path.join(SERVER, 'frontend', 'dist-desktop'));

step('Server package: Windows scripts');
copy(path.join(ROOT, 'windows'), path.join(SERVER, 'windows'), (src) => safe(src) && !/BUILD-RELEASE\.bat$/i.test(src));

step('Server package: Node.js runtime');
mkdir(path.join(SERVER, 'node'));
fs.copyFileSync(process.execPath, path.join(SERVER, 'node', 'node.exe'));
const nodeLicense = path.join(path.dirname(process.execPath), 'LICENSE');
if (fs.existsSync(nodeLicense)) fs.copyFileSync(nodeLicense, path.join(SERVER, 'node', 'LICENSE.txt'));

step('Guide');
const guide = path.join(ROOT, 'docs', 'GrowInch-Hosting-Guide.html');
if (fs.existsSync(guide)) {
  fs.copyFileSync(guide, path.join(OUT, 'GrowInch-Hosting-Guide.html'));
  fs.copyFileSync(guide, path.join(SERVER, 'GrowInch-Hosting-Guide.html'));
}
fs.writeFileSync(path.join(SERVER, 'START HERE.txt'), [
  'GrowInch Inventory - server package',
  '',
  'Open GrowInch-Hosting-Guide.html and follow it step by step.',
  '',
  'Short version (on the server laptop, after installing MongoDB Community Server):',
  '  1. windows\\1-SETUP.bat',
  '  2. windows\\2-SEED-DATABASE.bat',
  '  3. windows\\3-START-SERVER.bat',
  '  4. windows\\4-ENABLE-AUTOSTART.bat',
  '  5. Install GrowInch-Inventory-Setup.msi, open the app, activate the licence.',
  '',
].join('\r\n'));

step('Installers');
const msi = (dir, name) => {
  const f = fs.readdirSync(path.join(ROOT, dir, 'release')).find((n) => n.endsWith('.msi'));
  if (!f) throw new Error(`No MSI in ${dir}\\release - build it first`);
  mkdir(path.join(OUT, name));
  fs.copyFileSync(path.join(ROOT, dir, 'release', f), path.join(OUT, name, f));
  console.log(`  ${name}\\${f}`);
};
msi('desktop', '2-App-Installer');
msi('license-generator', '3-GrowInch-Office-Only');

step('Zip the server package');
const zip = path.join(OUT, '1-Server', `GrowInch-Server-${VERSION}.zip`);
rm(zip);
execSync(`powershell -NoProfile -Command "Compress-Archive -Path '${SERVER}\\*' -DestinationPath '${zip}' -CompressionLevel Optimal"`, { stdio: 'inherit' });

// Final safety check: no secrets in the server package
const leaks = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p); }
    else if (/^\.env(\.(?!example$).*)?$/i.test(e.name) || /\.pem$/i.test(e.name)) leaks.push(p);
  }
})(SERVER);
if (leaks.length) throw new Error(`Secret files found in package:\n${leaks.join('\n')}`);

// Replace the unzipped copy only if nobody has set it up (no settings file = not in use).
if (fs.existsSync(path.join(LIVE, 'backend', '.env.laptop'))) {
  console.log(`\n⚠️  ${LIVE} is set up / in use - left unchanged.`);
  console.log('   To update it: run windows\\5-STOP-SERVER.bat there, extract the new zip over it (Replace),');
  console.log('   then windows\\1-SETUP.bat and windows\\3-START-SERVER.bat.');
} else {
  rm(LIVE);
  fs.renameSync(SERVER, LIVE);
}
rm(path.join(OUT, '1-Server', '.staging'));

const mb = (f) => (fs.statSync(f).size / 1048576).toFixed(1);
console.log(`\n✅ Release ready in ${OUT}`);
console.log(`   Server zip: ${zip} (${mb(zip)} MB)`);
