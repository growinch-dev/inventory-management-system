// Modules per organization: the GrowInch super admin switches modules off/on and it applies to
// admin, manager and staff at once (API and menu, no new login). Super admin still sees all data.
const { chromium } = require('playwright-core');
const path = require('path');
const { B, CHROME, OUT } = require('../lib/env');

const call = async (method, url, token, body, tenantId) => {
  const h = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = 'Bearer ' + token;
  if (tenantId) h['X-Tenant-Id'] = tenantId;
  const r = await fetch(B + '/api' + url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => ({})) };
};
const login = async (e, p) => (await call('POST', '/auth/login', null, { email: e, password: p })).j.token;
const ok = (c, m) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1; };
const blocked = (r) => r.s === 403 && r.j.code === 'MODULE_DISABLED';

(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  const sa = await login('owner@growinch.test', 'Super@12345');
  const orgs = (await call('GET', '/admin/tenants', sa)).j.data;
  const A = orgs.find((o) => o.name === 'Click_Test_Co').id;
  await call('POST', `/admin/tenants/${A}/users`, sa, { name: 'Mani Manager', email: 'manager@click.test', password: 'Test@12345', role: 'manager' });
  await call('POST', `/admin/tenants/${A}/users`, sa, { name: 'Siva Staff', email: 'staff@click.test', password: 'Test@12345', role: 'staff' });
  const other = await call('POST', '/admin/tenants', sa, { companyName: 'Other Co', adminName: 'Other Admin', adminEmail: 'admin@other.test', adminPassword: 'Test@12345' });
  ok(other.s === 201, 'second organization created');
  const tok = { admin: await login('owner@click.test', 'Test@12345'), manager: await login('manager@click.test', 'Test@12345'), staff: await login('staff@click.test', 'Test@12345') };
  const otherTok = await login('admin@other.test', 'Test@12345');
  ok(tok.admin && tok.manager && tok.staff, 'admin, manager and staff of Click_Test_Co sign in');

  console.log('== Module on (default)');
  ok(!blocked(await call('POST', '/purchase-orders', tok.admin, {})), 'admin may create purchase orders');
  ok((await call('GET', '/reports/sales', tok.admin)).s === 200, 'admin opens the sales report');

  // browser sessions opened BEFORE the change (to prove no new login is needed)
  const browser = await chromium.launch({ executablePath: CHROME });
  const errs = [];
  const open = async (email) => {
    const p = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(B + '/login', { waitUntil: 'networkidle' });
    await p.fill('#email', email); await p.fill('#password', 'Test@12345'); await p.keyboard.press('Enter');
    await p.waitForURL((u) => !u.pathname.startsWith('/login')); await p.waitForLoadState('networkidle');
    return p;
  };
  const menu = async (p) => (await p.locator('nav[aria-label="Sidebar navigation"] a').allTextContents()).map((s) => s.trim());
  const pages = { admin: await open('owner@click.test'), manager: await open('manager@click.test'), staff: await open('staff@click.test') };
  await call('PUT', `/admin/tenants/${A}/modules`, sa, { warehouses: true });
  const before = {};
  for (const [role, p] of Object.entries(pages)) {
    await p.waitForTimeout(5500); await p.goto(B + '/products', { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
    before[role] = await menu(p);
  }
  ok(['Purchases', 'Reports', 'Expenses', 'Warehouses'].every((x) => before.admin.includes(x)), `admin menu before: ${before.admin.join(', ')}`);

  console.log('== Super admin switches Purchases, Reports, Expenses and Warehouses off');
  const off = await call('PUT', `/admin/tenants/${A}/modules`, sa, { purchases: false, reports: false, expenses: false, warehouses: false });
  ok(off.s === 200, 'modules saved');
  for (const role of ['admin', 'manager', 'staff']) {
    const t = tok[role];
    ok(blocked(await call('POST', '/purchase-orders', t, {})), `${role}: cannot create a purchase order (MODULE_DISABLED)`);
    ok(blocked(await call('GET', '/reports/sales', t)), `${role}: cannot open reports`);
    ok(blocked(await call('POST', '/expenses', t, { amount: 1 })), `${role}: cannot add an expense`);
    ok(blocked(await call('POST', '/warehouses', t, { name: 'X', code: 'X1' })), `${role}: cannot add a warehouse`);
  }
  const me = (await call('GET', '/auth/me', tok.staff)).j.tenant;
  ok(me.modules && me.modules.purchases === false && me.modules.reports === false, 'the company profile shows the modules off');
  ok((await call('GET', '/reports/sales', sa, null, A)).s === 200, 'super admin (viewing Click_Test_Co) still opens its reports - all data visible to the super admin');
  ok((await call('GET', '/reports/sales', otherTok)).s === 200, 'other organization is not affected');

  for (const [role, p] of Object.entries(pages)) {
    await p.waitForTimeout(5500);
    await p.goto(B + '/customers', { waitUntil: 'networkidle' }); await p.waitForTimeout(1000);
    const m = await menu(p);
    const gone = ['Purchases', 'Reports', 'Expenses', 'Warehouses'].filter((x) => before[role].includes(x));
    ok(gone.every((x) => !m.includes(x)), `${role}: menu hides ${gone.join(', ') || '(none were shown)'} without signing in again`);
  }
  await pages.admin.goto(B + '/warehouses', { waitUntil: 'networkidle' }); await pages.admin.waitForTimeout(600);
  ok(!new URL(pages.admin.url()).pathname.startsWith('/warehouses'), 'opening /warehouses directly goes back to the dashboard');
  await pages.admin.screenshot({ path: path.join(OUT, 'shots', 'modules-off-admin.png') });

  console.log('== Switched on again');
  await call('PUT', `/admin/tenants/${A}/modules`, sa, { purchases: true, reports: true, expenses: true, warehouses: true });
  ok(!blocked(await call('POST', '/purchase-orders', tok.manager, {})) && (await call('GET', '/reports/sales', tok.admin)).s === 200, 'API works again');
  await pages.admin.waitForTimeout(5500);
  await pages.admin.goto(B + '/products', { waitUntil: 'networkidle' }); await pages.admin.waitForTimeout(1000);
  const back = await menu(pages.admin);
  ok(['Purchases', 'Reports', 'Expenses', 'Warehouses'].every((x) => back.includes(x)), 'admin menu shows them again');
  ok((await call('PUT', `/admin/tenants/${A}/modules`, tok.admin, { purchases: false })).s === 403, 'a company admin cannot change modules (only the super admin)');
  console.log('  page errors:', errs.length ? errs : 'none');
  if (errs.length) process.exitCode = 1;
  await browser.close();
})().catch((e) => { console.error('FAILED', e.stack.split('\n').slice(0, 3).join(' | ')); process.exit(1); });
