// Licence period managed by the super admin: on/off, start/end date, 3/6 months, users.
const path = require('path');
const { chromium } = require('playwright-core');
const B = require('../lib/env').B;
const shots = path.join(require('../lib/env').OUT, 'shots');
const call = async (method, url, token, body, tenantId) => {
  const h = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = 'Bearer ' + token;
  if (tenantId) h['X-Tenant-Id'] = tenantId;
  const r = await fetch(B + '/api' + url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => ({})) };
};
const login = async (e, p) => (await call('POST', '/auth/login', null, { email: e, password: p })).j.token;
const ok = (c, m) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1; };
const ist = (offsetDays = 0) => new Date(Date.now() + 5.5 * 3600000 + offsetDays * 86400000).toISOString().slice(0, 10);

(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  const sa = await login('owner@growinch.test', 'Super@12345');
  await call('POST', '/admin/tenants', sa, { companyName: 'Kappa Water', adminName: 'Kappa Admin', adminEmail: 'admin@kappa.test', adminPassword: 'Test@12345', userLimit: 10 });
  const K = (await call('GET', '/admin/tenants', sa)).j.data.find((t) => t.name === 'Kappa Water');
  const ad = await login('admin@kappa.test', 'Test@12345');
  const works = async () => (await call('GET', '/products', ad)).s === 200;
  const set = (body) => call('PUT', `/admin/tenants/${K.id}/license-control`, sa, body);

  console.log('== Without a licence period (LICENSE_REQUIRED=false)');
  ok(await works() && !K.licence.required, 'organization works, licence "not required"');

  console.log('== Super admin sets a period');
  const s1 = await set({ enabled: true, startDate: ist(0), endDate: ist(90), maxUsers: 2 });
  ok(s1.s === 200 && s1.j.data.active && s1.j.data.managed, 'today -> +90 days: ' + s1.j.message);
  ok(await works(), 'organization works inside the period');
  const u1 = await call('POST', '/users', ad, { name: 'K1', email: 'k1@kappa.test', password: 'Test@12345', role: 'staff' });
  const u2 = await call('POST', '/users', ad, { name: 'K2', email: 'k2@kappa.test', password: 'Test@12345', role: 'staff' });
  ok(u1.s === 201 && u2.s === 403, 'users allowed 2: 3rd login refused -> ' + u2.j.message);
  ok((await call('POST', '/license/activate', ad, { key: 'GI2.x.y' })).s === 400, 'company admin cannot override with a key while GrowInch manages the period');

  console.log('== Switch off / on');
  await set({ enabled: false, startDate: ist(0), endDate: ist(90) });
  const off = await call('GET', '/products', ad);
  ok(off.s === 403 && off.j.code === 'LICENSE_REQUIRED' && /switched off/.test(off.j.message), 'switched off -> blocked: ' + off.j.message);
  ok((await call('GET', '/products', sa, null, K.id)).s === 200, 'super admin still opens the organization');
  await set({ enabled: true, startDate: ist(0), endDate: ist(90) });
  ok(await works(), 'switched on again -> works');

  console.log('== Dates');
  await set({ enabled: true, startDate: ist(5), endDate: ist(95) });
  const fut = await call('GET', '/products', ad);
  ok(fut.s === 403 && /starts on/.test(fut.j.message), 'start date in the future -> ' + fut.j.message);
  await set({ enabled: true, startDate: ist(-40), endDate: ist(-1) });
  const past = await call('GET', '/products', ad);
  ok(past.s === 403 && /expired on/.test(past.j.message), 'end date passed -> ' + past.j.message);
  await set({ enabled: true, startDate: ist(-40), endDate: ist(0) });
  ok(await works(), 'end date today -> still works until midnight');
  ok((await set({ enabled: true, startDate: ist(10), endDate: ist(5) })).s === 400, 'end before start refused');
  await set({ enabled: true, startDate: ist(0), endDate: null });
  ok(await works() && (await call('GET', '/license/status', ad)).j.data.expires === null, 'no end date -> works');

  console.log('== Sub-organization follows the main company');
  await call('PUT', `/admin/tenants/${K.id}/sub-org-limit`, sa, { limit: 1 });
  const sub = await call('POST', '/tenant/organizations', ad, { name: 'Kappa Unit 2' });
  await set({ enabled: false, startDate: ist(0), endDate: null });
  ok((await call('GET', '/products', ad, null, sub.j.data.id)).s === 403, 'main switched off -> sub-organization blocked too');

  console.log('== Remove the period');
  ok((await call('DELETE', `/admin/tenants/${K.id}/license-control`, sa)).s === 200 && (await works()), 'period removed -> back to "not required" (works)');

  // UI: super admin sets 6 months in the dialog; admin sees the Licence page when switched off
  const browser = await chromium.launch({ executablePath: require('../lib/env').CHROME });
  const s = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const errs = []; s.on('pageerror', (e) => errs.push(e.message));
  s.on('dialog', (d) => d.accept());
  await s.goto(B + '/login', { waitUntil: 'networkidle' });
  await s.fill('#email', 'owner@growinch.test'); await s.fill('#password', 'Super@12345'); await s.keyboard.press('Enter');
  await s.waitForURL((u) => !u.pathname.startsWith('/login')); await s.waitForTimeout(1200);
  await s.goto(B + '/admin/organizations', { waitUntil: 'networkidle' }); await s.waitForTimeout(600);
  const titles = await s.locator('h3').allTextContents();
  await s.locator('button:has-text("Set"), button:has-text("Manage")').nth(titles.filter((x) => ['Kappa Water', 'Kappa Unit 2'].includes(x)).indexOf('Kappa Water')).click();
  await s.waitForSelector('#lic-start');
  await s.fill('#lic-start', ist(0));
  await s.click('button:has-text("6 months")');
  const end6 = await s.inputValue('#lic-end');
  await s.fill('#lic-users', '5');
  await s.screenshot({ path: path.join(shots, 'licence-period.png') });
  await s.click('button:has-text("Save licence")'); await s.waitForTimeout(1200);
  const K2 = (await call('GET', '/admin/tenants', sa)).j.data.find((t) => t.id === K.id);
  ok(K2.licence.managed && K2.licence.active && K2.licence.maxUsers === 5 && end6 === (() => { const [y, m, d] = ist(0).split('-').map(Number); const x = new Date(Date.UTC(y, m - 1 + 6, d)); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); })(), `dialog: "6 months" -> end ${end6}, 5 users, saved and active`);
  ok((await s.locator('text=/until \\d/').count()) >= 1, 'card shows "until <date> · 5 users"');
  // switch off from the dialog
  await s.locator('button:has-text("Manage")').nth(titles.filter((x) => ['Kappa Water', 'Kappa Unit 2'].includes(x)).indexOf('Kappa Water')).click();
  await s.click('button[role="switch"][aria-label="Licence of Kappa Water"]');
  await s.click('button:has-text("Save licence")'); await s.waitForTimeout(1200);
  ok((await s.locator('text=switched off').count()) >= 1, 'card shows "switched off"');
  await s.screenshot({ path: path.join(shots, 'licence-cards-period.png') });
  // admin
  const a = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  a.on('pageerror', (e) => errs.push(e.message));
  await a.goto(B + '/login', { waitUntil: 'networkidle' });
  await a.fill('#email', 'admin@kappa.test'); await a.fill('#password', 'Test@12345'); await a.keyboard.press('Enter');
  await a.waitForURL((u) => u.pathname === '/license', { timeout: 15000 }).catch(() => {});
  await a.waitForTimeout(800);
  ok(new URL(a.url()).pathname === '/license' && (await a.locator('text=/switched off by GrowInch/').count()) === 1 && (await a.locator('#license-key').count()) === 0, 'admin sees the Licence page: "switched off by GrowInch", no key box');
  // ends in 10 days -> warning bar
  await set({ enabled: true, startDate: ist(-1), endDate: ist(10) });
  await a.goto(B + '/', { waitUntil: 'networkidle' }); await a.waitForTimeout(1500);
  ok((await a.locator('text=/Your GrowInch licence ends on/').count()) === 1, 'admin sees "licence ends on ... (N days left)" warning');
  await a.screenshot({ path: path.join(shots, 'licence-warning.png'), clip: { x: 0, y: 0, width: 1366, height: 160 } });
  console.log('  page errors:', errs.length ? errs : 'none');
  await browser.close();
})().catch((e) => { console.error('FAILED', e.stack.split('\n').slice(0, 3).join(' | ')); process.exit(1); });
