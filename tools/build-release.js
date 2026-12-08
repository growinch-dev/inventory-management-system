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
 *   web hosting bulid\GrowInch-Web\   web hosting build, ready to upload (Node.js, Docker or Render)
 *   web hosting bulid\GrowInch-Web-<v>.zip  the same, zipped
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
// server / web packages follow the backend version (2.x = PostgreSQL); the MSI keeps its own
const VERSION = require(path.join(ROOT, 'backend', 'package.json')).version;
const LIVE = path.join(OUT, '1-Server', 'GrowInch-Server'); // unzipped copy (may be in use)
// Build in a staging folder so a server already running from LIVE is never disturbed.
const SERVER = path.join(OUT, '1-Server', '.staging', 'GrowInch-Server');

const step = (m) => console.log(`\n▶ ${m}`);
const rm = (p) => fs.rmSync(p, { recursive: true, force: true });
const mkdir = (p) => fs.mkdirSync(p, { recursive: true });
const copy = (from, to, filter) => fs.cpSync(from, to, { recursive: true, filter });

// Never ship secrets or machine-specific data.
const SECRET = /(^|[\\/])(\.env(\..*)?|.*\.pem|logs|backups|stop\.flag|node_modules)$/i;
const keepEnvExample = (src) => /\.env(\.\w+)?\.example$/i.test(src); // .env.example, .env.web.example
// a real settings / key file (never shipped)
const isSecretFile = (name) => (/^\.env(\..*)?$/i.test(name) && !/^\.env(\.\w+)?\.example$/i.test(name)) || /\.pem$/i.test(name);
const safe = (src) => keepEnvExample(src) || !SECRET.test(src);

step(`Output: ${OUT}`);
mkdir(OUT);

step('Server package: backend source');
rm(SERVER);
mkdir(SERVER);
copy(path.join(ROOT, 'backend'), path.join(SERVER, 'backend'), safe);

step('Server package: production libraries (npm ci --omit=dev)');
execSync('npm ci --omit=dev --no-audit --no-fund', { cwd: path.join(SERVER, 'backend'), stdio: 'inherit' });
// MongoDB reader, only used by COPY-DATA-FROM-OLD-DATABASE.bat (copies an old MongoDB into PostgreSQL)
execSync('npm install mongodb@6 --no-save --omit=dev --no-audit --no-fund', { cwd: path.join(SERVER, 'backend'), stdio: 'inherit' });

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
    else if (isSecretFile(e.name)) leaks.push(p);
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

// ---------------------------------------------------------------------------
// Web hosting build (one server + PostgreSQL in the cloud for all organizations)
//   <OUT>\web hosting bulid\GrowInch-Web\        ready to upload / push to Git
//   <OUT>\web hosting bulid\GrowInch-Web-<v>.zip  the same, zipped
// No node_modules: the web server installs them (Linux or Windows, any CPU).
// ---------------------------------------------------------------------------
step('Web hosting build (web hosting bulid)');
const webDist = path.join(ROOT, 'frontend', 'dist');
if (!fs.existsSync(path.join(webDist, 'index.html'))) throw new Error('Run "npm run build" in frontend first (web screens)');
const WEB_OUT = path.join(OUT, 'web hosting bulid');
const WEB_STAGE = path.join(WEB_OUT, '.staging');
const WEB = path.join(WEB_STAGE, 'GrowInch-Web');
rm(WEB_STAGE);
mkdir(WEB);
copy(path.join(ROOT, 'backend'), path.join(WEB, 'backend'), safe);
copy(webDist, path.join(WEB, 'frontend', 'dist'));
if (fs.existsSync(guide)) fs.copyFileSync(guide, path.join(WEB, 'GrowInch-Hosting-Guide.html'));

// Docker image for this prebuilt package (the screens are already built)
fs.writeFileSync(path.join(WEB, 'Dockerfile'), [
  '# GrowInch Inventory - web server image (screens already built in frontend/dist)',
  'FROM node:22-alpine',
  'WORKDIR /app/backend',
  'COPY backend/package*.json ./',
  'RUN npm ci --omit=dev --no-audit --no-fund',
  'COPY backend/ ./',
  'COPY frontend/dist /app/frontend/dist',
  'ENV NODE_ENV=production SERVE_CLIENT=true PORT=5001',
  'EXPOSE 5001',
  'CMD ["node", "src/index.js"]',
  '',
].join('\n'));
fs.writeFileSync(path.join(WEB, '.dockerignore'), ['**/node_modules', '**/.env', '**/.env.*', '!**/.env.example', '!**/.env.web.example', '**/*.pem', '**/logs', ''].join('\n'));
for (const f of ['docker-compose.yml', 'render.yaml', '.env.example']) {
  if (fs.existsSync(path.join(ROOT, f))) fs.copyFileSync(path.join(ROOT, f), path.join(WEB, f));
}

fs.writeFileSync(path.join(WEB, 'START HERE - WEB.txt'), [
  `GrowInch Inventory ${VERSION} - web hosting build (PostgreSQL)`,
  '==============================================================',
  'One web server runs every organization. Customers open it in a browser.',
  'Full steps: GrowInch-Hosting-Guide.html -> "Host on the web".',
  '',
  'Choose ONE way:',
  '',
  'A) Render (easiest)',
  '   1. Put this folder in a GitHub repository.',
  '   2. Render -> New -> Blueprint -> pick the repository.',
  '      render.yaml creates the web app AND a PostgreSQL database and connects them.',
  '   3. In the service Environment set PUBLIC_APP_URL = your web address.',
  '   4. Service -> Shell:',
  '        SUPERADMIN_EMAIL=you@your-domain.com SUPERADMIN_PASSWORD=YourStrongPass node src/seeds/seedSuperAdmin.js',
  '',
  'B) Any server with Docker (AWS, Azure, DigitalOcean, Hostinger VPS...)',
  '   1. Copy this folder to the server.',
  '   2. Copy .env.example to .env and fill it in (JWT_SECRET, POSTGRES_PASSWORD, PUBLIC_APP_URL).',
  '   3. docker compose up -d          (starts the app + its own PostgreSQL)',
  '   4. docker compose exec app sh -c "SUPERADMIN_EMAIL=you@your-domain.com SUPERADMIN_PASSWORD=YourStrongPass node src/seeds/seedSuperAdmin.js"',
  '   Put a web server / load balancer with HTTPS in front of port 5001.',
  '',
  'C) Plain Node.js server (Node.js 20 or newer) + a cloud PostgreSQL (Neon, Supabase, RDS...)',
  '   1. Copy this folder to the server.',
  '   2. cd backend  then  npm install --omit=dev',
  '   3. Copy backend/.env.web.example to backend/.env and fill in',
  '      DATABASE_URL (postgres://...?sslmode=require), JWT_SECRET, PUBLIC_APP_URL.',
  '   4. SUPERADMIN_EMAIL=you@your-domain.com SUPERADMIN_PASSWORD=YourStrongPass node src/seeds/seedSuperAdmin.js',
  '   5. node src/index.js     (keep it running: pm2 start src/index.js --name growinch)',
  '',
  'Then open your web address, sign in as the super admin -> Platform -> Organizations -> Add Customer.',
  'Tables are created automatically on first start.',
  '',
  'Licences: with LICENSE_REQUIRED=true every organization needs its own GrowInch licence key',
  '(made with the License Generator for its Organization ID). The organization admin sees the',
  'Organization ID on the Licence page after signing in; the super admin can activate keys in',
  'Platform -> Organizations. Set LICENSE_REQUIRED=false to run without licence keys.',
  '',
  'Data from the old MongoDB (optional, run once):',
  '   cd backend  ->  npm install mongodb --no-save',
  '   node src/seeds/copyFromMongo.js "mongodb+srv://user:pass@cluster.../growinch-inventory"',
  '   (uses DATABASE_URL from backend/.env; keeps all ids and passwords; safe to run again)',
  '',
].join('\r\n'));

const webLeaks = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (isSecretFile(e.name)) webLeaks.push(p);
  }
})(WEB);
if (webLeaks.length) throw new Error(`Secret files found in web package:\n${webLeaks.join('\n')}`);

const webZip = path.join(WEB_OUT, `GrowInch-Web-${VERSION}.zip`);
rm(webZip);
execSync(`powershell -NoProfile -Command "Compress-Archive -Path '${WEB_STAGE}\\*' -DestinationPath '${webZip}' -CompressionLevel Optimal"`, { stdio: 'inherit' });
// unzipped copy next to the zip (replaced on every build; nothing in it is edited by hand)
rm(path.join(WEB_OUT, 'GrowInch-Web'));
fs.renameSync(WEB, path.join(WEB_OUT, 'GrowInch-Web'));
rm(WEB_STAGE);
console.log(`   Web hosting build: ${path.join(WEB_OUT, 'GrowInch-Web')}`);
console.log(`   Web zip: ${webZip} (${(fs.statSync(webZip).size / 1048576).toFixed(1)} MB)`);

const mb = (f) => (fs.statSync(f).size / 1048576).toFixed(1);
console.log(`\n✅ Release ready in ${OUT}`);
console.log(`   Server zip: ${zip} (${mb(zip)} MB)`);
