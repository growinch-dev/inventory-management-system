#!/usr/bin/env node
/**
 * GrowInch Inventory - automatic test run for the whole application.
 *
 * For every suite it: makes a fresh PostgreSQL test database (growinch_test_*), adds the start data,
 * starts the real server (backend + built frontend) on a test port, runs the suite in Chrome/Edge
 * and through the API, stops the server and drops the test database.
 * Your own databases and running servers are never touched.
 *
 *   node run-tests.js                 all suites
 *   node run-tests.js pos modules     only these suites
 *   node run-tests.js --list          list the suites
 *   node run-tests.js --build         build the frontend first (done anyway when there is no build)
 *   node run-tests.js --keep-db       keep the test databases afterwards (to look into a failure)
 *   node run-tests.js forms --merge   rerun some suites and update the last report
 *
 * Settings (environment or tests/test.env):
 *   TEST_DATABASE_URL   postgres://user:password@host:5432   (server only, no database name)
 *     or TEST_PG_HOST / TEST_PG_PORT / TEST_PG_USER / TEST_PG_PASSWORD   (default localhost 5432 postgres)
 *   TEST_PORT           port for the test server (default 8090)
 *   TEST_BROWSER        path to chrome.exe / msedge.exe (found automatically)
 *
 * Results: tests/output/report.html, tests/output/results.json, logs in tests/output/logs.
 */
const fs = require('fs');
const path = require('path');
const net = require('net');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const BE = path.join(ROOT, 'backend');
const FE = path.join(ROOT, 'frontend');
const OUT = path.join(__dirname, 'output');
const LOGS = path.join(OUT, 'logs');

// ---------- settings ----------
const envFile = path.join(__dirname, 'test.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
const PORT = Number(process.env.TEST_PORT || 8090);
const BASE = `http://localhost:${PORT}`;
const SUPER = { email: 'owner@growinch.test', password: 'Super@12345' };
const pgServerUrl = (() => {
  if (process.env.TEST_DATABASE_URL) { // keep server + login, drop any database name
    const u = new URL(process.env.TEST_DATABASE_URL);
    return `${u.protocol}//${u.username}${u.password ? ':' + u.password : ''}@${u.host}`;
  }
  const e = encodeURIComponent;
  const user = process.env.TEST_PG_USER || 'postgres';
  const pw = process.env.TEST_PG_PASSWORD;
  return `postgres://${e(user)}${pw ? ':' + e(pw) : ''}@${process.env.TEST_PG_HOST || 'localhost'}:${process.env.TEST_PG_PORT || 5432}`;
})();
const dbUrl = (db) => `${pgServerUrl}/${db}`;
const hidePw = (s) => s.replace(/\/\/([^:/@]+):[^@]*@/, '//$1:***@');

// ---------- suites ----------
const DEMO = { SEED_DEMO: '1', COMPANY_NAME: 'Click_Test_Co', ADMIN_NAME: 'Click_Owner', ADMIN_EMAIL: 'owner@click.test', ADMIN_PASSWORD: 'Test@12345' };
const ALPHA = { SEED_DEMO: '1', COMPANY_NAME: 'Alpha Water Co', ADMIN_NAME: 'Alpha_Admin', ADMIN_EMAIL: 'admin@alpha.test', ADMIN_PASSWORD: 'Test@12345' };
const SUITES = [
  { name: 'api', file: 'api.test.js', title: 'API: every module (create, workflow, lists, reports)', seed: DEMO, prep: 'enable' },
  { name: 'pages', file: 'pages.test.js', title: 'Every screen opens without errors (India)', seed: DEMO, prep: 'enable' },
  { name: 'pages-uae', file: 'pages.test.js', title: 'Every screen opens without errors (UAE company)', seed: DEMO, prep: 'enable-uae' },
  { name: 'dashboard-products', file: 'dashboard-products.test.js', title: 'Dashboard and Products: bugs of the December 2026 QA report stay fixed' },
  { name: 'stock-pages', file: 'stock-pages.test.js', title: 'Movements, Transfers, Labels: bugs of the QA report of 28 December 2026 stay fixed' },
  { name: 'warehouses-vendors', file: 'warehouses-vendors.test.js', title: 'Stock per warehouse, safe transfers, Warehouses and Vendors: bugs of the second QA report of 28 December 2026 stay fixed' },
  { name: 'sales-purchases', file: 'sales-purchases.test.js', title: 'Purchase orders, invoices, challans, POS and production: bugs of the third QA report of 28 December 2026 stay fixed' },
  { name: 'forms', file: 'forms.test.js', title: 'Every input box and Add popup takes clicks and typing', seed: DEMO, prep: 'enable' },
  { name: 'ui-layout', file: 'ui-layout.test.js', title: 'Screen layout on desktop and phone (nothing cut off)', seed: DEMO, prep: 'enable' },
  { name: 'modules', file: 'modules.test.js', title: 'Modules on/off per organization (admin, manager, staff)', seed: DEMO, prep: 'enable' },
  { name: 'organizations', file: 'organizations.test.js', title: 'Organizations, logins, sub-organizations, switching off', seed: ALPHA },
  { name: 'login-limits', file: 'login-limits.test.js', title: 'Login (user) limit per organization' },
  { name: 'product-limits', file: 'product-limits.test.js', title: 'Product limit / not allowed per organization' },
  { name: 'activity-log', file: 'activity-log.test.js', title: 'Activity log: sign-in and sign-out per organization' },
  { name: 'licence', file: 'licence.test.js', title: 'Organization licence keys (licence required)', licence: true },
  { name: 'licence-period', file: 'licence-period.test.js', title: 'Licence on/off and start/end dates by the super admin' },
  { name: 'logo', file: 'logo.test.js', title: 'Organization logo on invoices (optional)' },
  { name: 'pos', file: 'pos.test.js', title: 'POS / quick sale', seed: DEMO, prep: 'enable' },
  { name: 'workflows', file: 'workflows.test.js', title: 'Every module step by step: stock, statuses, money, reports, users', seed: DEMO, prep: 'enable' },
  { name: 'forms-save', file: 'forms-save.test.js', title: 'Every main form filled and saved in the browser, checked in the database', seed: DEMO, prep: 'enable' },
  { name: 'sales-ui', file: 'sales-ui.test.js', title: 'Sales in the browser: invoice form, statuses, stock, reports', seed: DEMO, prep: 'enable' },
  { name: 'invoice-picker', file: 'invoice-picker.test.js', title: 'Product search shows prices (invoice, POS, challan)', seed: DEMO, prep: 'enable' },
  { name: 'languages', file: 'languages.test.js', title: 'Language per country: menu, whole app, data untouched, back to English', seed: DEMO, prep: 'enable' },
  { name: 'countries', file: 'countries.test.js', title: 'Country per organization: India, UAE, Sri Lanka, Malaysia, Singapore' },
  { name: 'any-country', file: 'any-country.test.js', title: 'Any country, own tax rates, products without barcode' },
];

// ---------- helpers ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const pg = () => require(path.join(BE, 'node_modules', 'pg'));

async function adminSql(sql) {
  const { Client } = pg();
  const c = new Client({ connectionString: dbUrl('postgres'), ssl: /sslmode=require/.test(pgServerUrl) ? { rejectUnauthorized: false } : undefined });
  await c.connect();
  try { return await c.query(sql); } finally { await c.end(); }
}
async function dropDb(db) {
  if (!/^growinch_test_[a-z0-9_]+$/.test(db)) throw new Error('refusing to drop ' + db);
  await adminSql(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);
}
const portFree = (port) => new Promise((resolve) => {
  const s = net.createServer().once('error', () => resolve(false)).once('listening', () => s.close(() => resolve(true))).listen(port);
});
async function waitHealth(child) {
  for (let i = 0; i < 90; i++) {
    if (child.exitCode !== null) return false;
    try { if ((await fetch(BASE + '/api/health')).ok) return true; } catch { /* not yet */ }
    await sleep(1000);
  }
  return false;
}
const run = (cmd, args, opts) => new Promise((resolve) => {
  const child = spawn(cmd, args, { ...opts, windowsHide: true });
  let out = '';
  child.stdout.on('data', (d) => { out += d; if (opts.echo) process.stdout.write(d); });
  child.stderr.on('data', (d) => { out += d; if (opts.echo) process.stdout.write(d); });
  const timer = opts.timeout ? setTimeout(() => { out += '\nFAILED timed out\n'; child.kill(); }, opts.timeout) : null;
  child.on('close', (code) => { if (timer) clearTimeout(timer); resolve({ code, out }); });
});
const stop = async (child) => {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
  else child.kill('SIGTERM');
  for (let i = 0; i < 20 && child.exitCode === null; i++) await sleep(250);
};

async function prep(kind) {
  if (!kind) return;
  const j = (m, u, t, b) => fetch(BASE + '/api' + u, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined }).then((r) => r.json());
  const sa = (await j('POST', '/auth/login', null, SUPER)).token;
  for (const t of (await j('GET', '/admin/tenants', sa)).data || []) {
    await j('PUT', `/admin/tenants/${t.id}/modules`, sa, { warehouses: true, labels: true });
    await j('PUT', `/admin/tenants/${t.id}/user-limit`, sa, { limit: 0 });
    if (kind === 'enable-uae') await j('PUT', `/admin/tenants/${t.id}/country`, sa, { countryCode: 'AE' });
  }
}

// ---------- one suite ----------
async function runSuite(s, ctx) {
  const db = 'growinch_test_' + s.name.replace(/-/g, '_');
  const started = Date.now();
  const res = { name: s.name, title: s.title, file: s.file, checks: [], notes: [], status: 'failed', seconds: 0 };
  const serverLog = path.join(LOGS, `${s.name}-server.log`);
  let server;
  try {
    await dropDb(db);
    const base = {
      ...process.env,
      ENV_FILE: '.env.automatic-tests-none', // never read backend/.env
      NODE_ENV: 'test',
      DATABASE_URL: dbUrl(db),
      DATABASE_SSL: process.env.TEST_DATABASE_SSL || '',
      JWT_SECRET: 'automatic-tests-' + crypto.randomBytes(8).toString('hex'),
      JWT_EXPIRE: '7d',
      DEFAULT_PLAN: 'enterprise',
      SUPERADMIN_EMAIL: SUPER.email,
      SUPERADMIN_PASSWORD: SUPER.password,
    };
    // start data
    const seed = s.seed
      ? await run(process.execPath, ['src/seeds/seedInitialSetup.js'], { cwd: BE, env: { ...base, ...s.seed }, timeout: 300000 })
      : await run(process.execPath, ['src/seeds/seedSuperAdmin.js'], { cwd: BE, env: base, timeout: 120000 });
    fs.writeFileSync(path.join(LOGS, `${s.name}-seed.log`), hidePw(seed.out));
    if (seed.code !== 0) throw new Error('start data failed (see logs/' + s.name + '-seed.log)');
    // server
    const outFd = fs.openSync(serverLog, 'w');
    server = spawn(process.execPath, ['src/index.js'], {
      cwd: BE, windowsHide: true, stdio: ['ignore', outFd, outFd],
      env: { ...base, PORT: String(PORT), SERVE_CLIENT: 'true', LICENSE_REQUIRED: s.licence ? 'true' : 'false', TEST_LICENSE_PUBLIC_KEY: ctx.publicKey },
    });
    if (!(await waitHealth(server))) throw new Error('server did not start (see logs/' + s.name + '-server.log)');
    await sleep(1500);
    await prep(s.prep);
    // the suite
    const r = await run(process.execPath, [path.join(__dirname, 'suites', s.file)], {
      cwd: __dirname, echo: ctx.verbose, timeout: 15 * 60 * 1000,
      env: { ...process.env, TEST_BASE_URL: BASE, TEST_OUTPUT_DIR: OUT, TEST_LICENSE_PRIVATE_KEY_FILE: ctx.keyFile },
    });
    fs.writeFileSync(path.join(LOGS, `${s.name}.log`), r.out);
    let section = '';
    for (const line of r.out.split(/\r?\n/)) {
      const sec = /^==\s*(.+)$/.exec(line.trim());
      if (sec) { section = sec[1]; continue; }
      const m = /^\s*(PASS|FAIL)\s+(.*)$/.exec(line);
      if (m) res.checks.push({ ok: m[1] === 'PASS', text: m[2].trim(), section });
      else if (/^FAILED\b/.test(line.trim())) res.notes.push(line.trim());
    }
    const failed = res.checks.filter((c) => !c.ok).length;
    res.status = r.code === 0 && failed === 0 && res.checks.length > 0 && !res.notes.length ? 'passed' : 'failed';
    if (r.code !== 0 && !failed && !res.notes.length) res.notes.push(`suite stopped with exit code ${r.code} (see logs/${s.name}.log)`);
  } catch (e) {
    res.notes.push(e.message);
  } finally {
    await stop(server);
    if (fs.existsSync(serverLog)) {
      const errs = fs.readFileSync(serverLog, 'utf8').split(/\r?\n/).filter((l) => /^(\w*Error|TypeError|ReferenceError)\b|Unhandled/.test(l));
      res.serverErrors = errs.length;
      if (errs.length) res.notes.push(`server log has ${errs.length} error line(s), first: ${errs[0].slice(0, 200)}`);
    }
    if (!ctx.keepDb) await dropDb(db).catch(() => {});
    res.seconds = Math.round((Date.now() - started) / 1000);
  }
  return res;
}

// ---------- report ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function writeReport(results, meta) {
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ ...meta, results }, null, 2));
  const total = results.reduce((n, r) => n + r.checks.length, 0);
  const failedChecks = results.reduce((n, r) => n + r.checks.filter((c) => !c.ok).length, 0);
  const passedSuites = results.filter((r) => r.status === 'passed').length;
  const rows = results.map((r) => {
    const groups = [];
    for (const c of r.checks) {
      let g = groups[groups.length - 1];
      if (!g || g.section !== c.section) groups.push(g = { section: c.section, items: [] });
      g.items.push(c);
    }
    const body = groups.map((g) => `${g.section ? `<h4>${esc(g.section)}</h4>` : ''}<ul>${g.items.map((c) => `<li class="${c.ok ? 'ok' : 'bad'}"><span>${c.ok ? 'PASS' : 'FAIL'}</span>${esc(c.text)}</li>`).join('')}</ul>`).join('');
    const notes = r.notes.length ? `<div class="notes">${r.notes.map(esc).join('<br>')}</div>` : '';
    const nf = r.checks.filter((c) => !c.ok).length;
    return `<details${r.status === 'passed' ? '' : ' open'}><summary><b class="${r.status}">${r.status === 'passed' ? 'PASSED' : 'FAILED'}</b><span class="t">${esc(r.title)}</span><span class="m">${r.checks.length - nf}/${r.checks.length} checks · ${r.seconds}s · ${esc(r.name)}</span></summary>${notes}${body}</details>`;
  }).join('\n');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GrowInch Test Report</title>
<style>
:root{--bg:#f6f7fb;--card:#fff;--ink:#1f2433;--mute:#667085;--ok:#12805c;--okbg:#e7f6ef;--bad:#c4321c;--badbg:#fdecea;--line:#e6e8ef}
@media (prefers-color-scheme:dark){:root{--bg:#12141a;--card:#1b1e26;--ink:#e8eaf0;--mute:#9aa2b1;--ok:#4ad295;--okbg:#14301f;--bad:#ff7b6b;--badbg:#3a1a16;--line:#2a2e39}}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:1000px;margin:0 auto;padding:24px 16px}
h1{margin:0 0 4px;font-size:24px}.sub{color:var(--mute);margin:0 0 20px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:20px}
.tile{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px}.tile b{display:block;font-size:26px}.tile span{color:var(--mute);font-size:13px}
details{background:var(--card);border:1px solid var(--line);border-radius:12px;margin-bottom:10px;padding:0 16px}
summary{cursor:pointer;padding:14px 0;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
summary b{font-size:12px;padding:2px 8px;border-radius:999px}.passed{color:var(--ok);background:var(--okbg)}.failed{color:var(--bad);background:var(--badbg)}
.t{font-weight:600;flex:1;min-width:200px}.m{color:var(--mute);font-size:13px}
h4{margin:10px 0 4px;font-size:13px;color:var(--mute);text-transform:uppercase;letter-spacing:.04em}
ul{list-style:none;margin:0 0 14px;padding:0}li{display:flex;gap:10px;padding:4px 0;border-top:1px solid var(--line);font-size:14px;overflow-wrap:anywhere}
li span{flex:0 0 40px;font-size:11px;font-weight:700;padding-top:3px}li.ok span{color:var(--ok)}li.bad span{color:var(--bad)}li.bad{background:var(--badbg)}
.notes{background:var(--badbg);color:var(--bad);border-radius:8px;padding:8px 12px;margin-bottom:10px;font-size:13px;overflow-wrap:anywhere}
</style></head><body><main>
<h1>GrowInch Inventory - automatic test report</h1>
<p class="sub">${esc(meta.finished)} · ${esc(meta.database)} · ${esc(meta.browser)}</p>
<div class="tiles">
<div class="tile"><b class="${passedSuites === results.length ? '' : ''}">${passedSuites}/${results.length}</b><span>suites passed</span></div>
<div class="tile"><b>${total - failedChecks}/${total}</b><span>checks passed</span></div>
<div class="tile"><b>${failedChecks}</b><span>checks failed</span></div>
<div class="tile"><b>${Math.round(meta.seconds / 60)} min</b><span>run time</span></div>
</div>
${rows}
<p class="sub">Screenshots: output/shots · logs: output/logs</p>
</main></body></html>`;
  fs.writeFileSync(path.join(OUT, 'report.html'), html);
}

// ---------- main ----------
(async () => {
  const args = process.argv.slice(2);
  if (args.includes('--list')) { SUITES.forEach((s) => log(`${s.name.padEnd(16)} ${s.title}`)); return; }
  const only = args.filter((a) => !a.startsWith('--'));
  const unknown = only.filter((n) => !SUITES.some((s) => s.name === n));
  if (unknown.length) { log('Unknown suite(s): ' + unknown.join(', ') + '\nUse --list to see them.'); process.exit(2); }
  const chosen = only.length ? SUITES.filter((s) => only.includes(s.name)) : SUITES;
  const ctx = { keepDb: args.includes('--keep-db'), verbose: args.includes('--verbose') };

  // checks before starting
  const problems = [];
  if (!fs.existsSync(path.join(BE, 'node_modules'))) problems.push('backend packages missing: run "npm install" in the backend folder');
  try { require.resolve('playwright-core', { paths: [__dirname] }); } catch { problems.push('test packages missing: run "npm install" in the tests folder'); }
  const { CHROME } = require('./lib/env');
  if (!fs.existsSync(CHROME)) problems.push('Chrome or Edge not found: set TEST_BROWSER to the browser .exe');
  if (!(await portFree(PORT))) problems.push(`port ${PORT} is in use: close that program or set TEST_PORT to a free port`);
  if (!problems.length) {
    try { await adminSql('select 1'); } catch (e) { problems.push(`cannot connect to PostgreSQL at ${hidePw(pgServerUrl)}: ${e.message}\n  Set TEST_PG_PASSWORD (or TEST_DATABASE_URL) in tests/test.env`); }
  }
  if (problems.length) { log('Cannot start the tests:\n- ' + problems.join('\n- ')); process.exit(2); }

  if (args.includes('--build') || !fs.existsSync(path.join(FE, 'dist', 'index.html'))) {
    log('Building the frontend...');
    const b = spawnSync('npm run build', { cwd: FE, shell: true, stdio: 'inherit' });
    if (b.status !== 0) { log('Frontend build failed.'); process.exit(2); }
  }

  // --merge: rerun some suites and update the last report (other suites keep their last result)
  const prevFile = path.join(OUT, 'results.json');
  const previous = args.includes('--merge') && fs.existsSync(prevFile) ? JSON.parse(fs.readFileSync(prevFile, 'utf8')).results : null;
  if (!previous) fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(LOGS, { recursive: true });
  // throwaway licence key pair for this run (the licence suite signs keys with it)
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  ctx.publicKey = publicKey.export({ type: 'spki', format: 'pem' });
  ctx.keyFile = path.join(OUT, 'test-licence-key.pem');
  fs.writeFileSync(ctx.keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }));

  const t0 = Date.now();
  log(`GrowInch automatic tests - ${chosen.length} suite(s), database ${hidePw(pgServerUrl)}, server ${BASE}\n`);
  let results = [];
  for (const [i, s] of chosen.entries()) {
    process.stdout.write(`[${i + 1}/${chosen.length}] ${s.title} ... `);
    const r = await runSuite(s, ctx);
    results.push(r);
    const nf = r.checks.filter((c) => !c.ok).length;
    log(`${r.status === 'passed' ? 'PASSED' : 'FAILED'}  ${r.checks.length - nf}/${r.checks.length} checks, ${r.seconds}s`);
    for (const c of r.checks.filter((x) => !x.ok).slice(0, 10)) log('      FAIL ' + c.text);
    for (const n of r.notes) log('      ' + n);
  }
  fs.rmSync(ctx.keyFile, { force: true });
  if (previous) {
    const now = results;
    results = SUITES.map((s) => now.find((r) => r.name === s.name) || previous.find((r) => r.name === s.name)).filter(Boolean);
    log(`(merged with the last report: ${now.map((r) => r.name).join(', ')} rerun)`);
  }
  const meta = {
    finished: new Date().toLocaleString(), database: hidePw(pgServerUrl), browser: path.basename(CHROME),
    seconds: previous ? results.reduce((n, r) => n + r.seconds, 0) : Math.round((Date.now() - t0) / 1000),
  };
  writeReport(results, meta);
  const total = results.reduce((n, r) => n + r.checks.length, 0);
  const bad = results.reduce((n, r) => n + r.checks.filter((c) => !c.ok).length, 0);
  const passed = results.filter((r) => r.status === 'passed').length;
  log(`\n${passed}/${results.length} suites passed, ${total - bad}/${total} checks passed (${Math.round(meta.seconds / 60)} min)`);
  log(`Report: ${path.join(OUT, 'report.html')}`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error('Test run stopped:', e.stack); process.exit(2); });
