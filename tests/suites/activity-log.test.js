// Super admin usage log: sign-ins, sign-outs, failed sign-ins per organization.
const path = require('path');
const { chromium } = require('playwright-core');
const B = require('../lib/env').B;
const shots = path.join(require('../lib/env').OUT, 'shots');
const call = async (method, url, token, body) => {
  const h = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = 'Bearer ' + token;
  const r = await fetch(B + '/api' + url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => ({})) };
};
const login = async (e, p) => (await call('POST', '/auth/login', null, { email: e, password: p })).j.token;
const ok = (c, m) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1; };

(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  const sa = await login('owner@growinch.test', 'Super@12345');
  for (const [n, e] of [['Delta Agencies', 'admin@delta.test'], ['Echo Mart', 'admin@echo.test']]) {
    await call('POST', '/admin/tenants', sa, { companyName: n, adminName: n + ' Admin', adminEmail: e, adminPassword: 'Test@12345' });
  }
  const orgs = (await call('GET', '/admin/tenants', sa)).j.data;
  const D = orgs.find((t) => t.name === 'Delta Agencies');
  const st = await call('POST', `/admin/tenants/${D.id}/users`, sa, { name: 'Delta Staff', email: 'staff@delta.test', password: 'Test@12345', role: 'staff' });

  // real browser sign-in and sign-out
  const browser = await chromium.launch({ executablePath: require('../lib/env').CHROME });
  const p = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(B + '/login', { waitUntil: 'networkidle' });
  await p.fill('#email', 'admin@delta.test'); await p.fill('#password', 'Test@12345'); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login')); await p.waitForLoadState('networkidle');
  await p.click('button[aria-haspopup="true"]');
  await p.click('button:has-text("Logout")');
  await p.waitForURL((u) => u.pathname.startsWith('/login')); await p.waitForTimeout(800);

  // failed attempts and another organization
  await call('POST', '/auth/login', null, { email: 'admin@delta.test', password: 'wrong-password' });
  await call('PUT', `/admin/users/${st.j.data.id}`, sa, { isActive: false });
  await call('POST', '/auth/login', null, { email: 'staff@delta.test', password: 'Test@12345' });
  await login('admin@echo.test', 'Test@12345');

  const d = (await call('GET', `/admin/activity?tenant=${D.id}`, sa)).j;
  const acts = d.data.map((r) => `${r.action}${r.reason ? '(' + r.reason + ')' : ''}:${r.email}`);
  console.log('  Delta log (newest first):', acts.join(' | '));
  ok(d.data.some((r) => r.action === 'login' && r.email === 'admin@delta.test' && /Chrome on Windows/.test(r.device) && r.ip), 'browser sign-in recorded with device + IP: ' + d.data.find((r) => r.action === 'login').device + ', ' + d.data.find((r) => r.action === 'login').ip);
  ok(d.data.some((r) => r.action === 'logout' && r.email === 'admin@delta.test'), 'sign-out from the user menu recorded');
  ok(d.data.some((r) => r.action === 'login_failed' && r.reason === 'Wrong password'), 'wrong password recorded');
  ok(d.data.some((r) => r.action === 'login_failed' && r.reason === 'Login is switched off' && r.email === 'staff@delta.test'), 'switched-off login attempt recorded');
  ok(d.data.every((r) => r.organization === 'Delta Agencies'), 'filter shows only Delta (Echo kept separate)');
  ok((await call('GET', '/admin/activity?action=login_failed', sa)).j.total === 2, 'filter by activity: 2 failed sign-ins');
  ok((await call('GET', '/admin/activity?q=echo', sa)).j.data.every((r) => r.email === 'admin@echo.test'), 'search by user');
  ok((await call('GET', '/admin/activity?tenant=growinch', sa)).j.data.every((r) => r.organization === 'GrowInch'), 'GrowInch staff sign-ins listed separately');
  ok((await call('GET', '/admin/activity', await login('admin@echo.test', 'Test@12345'))).s === 403, 'company admins cannot read the log');

  // super admin page
  const s = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  s.on('pageerror', (e) => errs.push(e.message));
  await s.goto(B + '/login', { waitUntil: 'networkidle' });
  await s.fill('#email', 'owner@growinch.test'); await s.fill('#password', 'Super@12345'); await s.keyboard.press('Enter');
  await s.waitForURL((u) => !u.pathname.startsWith('/login')); await s.waitForTimeout(1500);
  await s.goto(B + '/admin/organizations', { waitUntil: 'networkidle' }); await s.waitForTimeout(600);
  await s.locator('a:has-text("Activity log")').filter({ hasNotText: 'Sign' }).last().click().catch(() => {});
  await s.goto(B + `/admin/activity?tenant=${D.id}`, { waitUntil: 'networkidle' }); await s.waitForTimeout(800);
  const rows = await s.locator('table tbody tr').count();
  ok(rows === d.data.length, `Activity log page lists ${rows} Delta entries`);
  ok((await s.locator('nav[aria-label="Sidebar navigation"] a:has-text("Activity log")').count()) === 1, '"Activity log" in the super admin menu');
  await s.screenshot({ path: path.join(shots, 'activity-log.png') });
  console.log('  page errors:', errs.length ? errs : 'none');
  await browser.close();
})().catch((e) => { console.error('FAILED', e.message.split('\n')[0]); process.exit(1); });
