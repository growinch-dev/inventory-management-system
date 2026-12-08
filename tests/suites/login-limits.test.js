// New organizations: no categories, product without category, login limit set by the super admin.
const { chromium } = require('playwright-core');
const path = require('path');
const B = require('../lib/env').B;
const shots = path.join(require('../lib/env').OUT, 'shots');
const call = async (method, url, token, body, tenantId) => {
  const h = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = 'Bearer ' + token;
  if (tenantId) h['X-Tenant-Id'] = tenantId;
  const r = await fetch(B + '/api' + url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => ({})) };
};
const login = async (email, password) => (await call('POST', '/auth/login', null, { email, password })).j.token;
const ok = (c, m) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1; };

(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  const sa = await login('owner@growinch.test', 'Super@12345');
  console.log('== New organization');
  const c = await call('POST', '/admin/tenants', sa, { companyName: 'Material Company', adminName: 'Mat Admin', adminEmail: 'admin@material.test', adminPassword: 'Test@12345', userLimit: 3 });
  ok(c.s === 201, 'super admin creates "Material Company" with max 3 logins');
  const T = (await call('GET', '/admin/tenants', sa)).j.data.find((t) => t.name === 'Material Company');
  ok(T.userLimit === 3 && T.activeUserCount === 1, `card shows logins ${T.activeUserCount} of ${T.userLimit}`);
  const ad = await login('admin@material.test', 'Test@12345');
  ok((await call('GET', '/categories', ad)).j.data.length === 0, 'starts with NO categories');
  const p1 = await call('POST', '/products', ad, { name: 'Steel Rod', sku: 'SR-1', unitPrice: 120 });
  ok(p1.s === 201 && !p1.j.data.category, 'product saved WITHOUT a category');
  const cat = await call('POST', '/categories', ad, { name: 'Steel', value: 'steel', type: 'other' });
  ok(cat.s === 201, 'admin adds own category "Steel"');
  const p2 = await call('POST', '/products', ad, { name: 'Steel Plate', sku: 'SP-1', unitPrice: 300, category: 'steel' });
  ok(p2.s === 201 && p2.j.data.category === 'steel', 'product saved WITH own category');
  ok((await call('PUT', `/categories/${cat.j.data._id}`, ad, { name: 'Steel items' })).s === 200, 'own category can be edited');

  console.log('== Login limit (3 incl. admin)');
  const u = (n) => call('POST', '/users', ad, { name: 'User ' + n, email: `u${n}@material.test`, password: 'Test@12345', role: 'staff' });
  ok((await u(1)).s === 201 && (await u(2)).s === 201, 'admin creates login 2 and 3');
  const u3 = await u(3);
  ok(u3.s === 403 && u3.j.code === 'USER_LIMIT', '4th login refused: ' + u3.j.message);
  ok((await call('POST', `/admin/tenants/${T.id}/users`, sa, { name: 'X', email: 'x@material.test', password: 'Test@12345', role: 'staff' })).s === 403, 'super admin also gets "full" until the limit is raised');
  ok((await call('POST', '/users', ad, { name: 'Dup', email: 'admin@material.test', password: 'Test@12345', role: 'staff' })).s === 400, 'same email as another login refused');
  const list = (await call('GET', '/users', ad)).j.data;
  const staff1 = list.find((x) => x.email === 'u1@material.test');
  ok((await call('PUT', `/users/${staff1._id}`, ad, { isActive: false })).s === 200, 'switch one login off frees a place');
  ok((await u(3)).s === 201, 'now a new login can be created');
  const back = await call('PUT', `/users/${staff1._id}`, ad, { isActive: true });
  ok(back.s === 403, 'switching the old login back on is refused while full');
  ok((await call('PUT', `/admin/tenants/${T.id}/user-limit`, sa, { limit: 5 })).s === 200, 'super admin raises limit to 5');
  ok((await call('PUT', `/users/${staff1._id}`, ad, { isActive: true })).s === 200, 'old login can be switched on again');

  console.log('== Sub-organization');
  await call('PUT', `/admin/tenants/${T.id}/sub-org-limit`, sa, { limit: 1 });
  const sub = await call('POST', '/tenant/organizations', ad, { name: 'Material Unit 2' });
  ok(sub.s === 201 && (await call('GET', '/categories', ad, null, sub.j.data.id)).j.data.length === 0, 'sub-organization also starts with no categories');

  // UI
  const browser = await chromium.launch({ executablePath: require('../lib/env').CHROME });
  const pg = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto(B + '/login', { waitUntil: 'networkidle' });
  await pg.fill('#email', 'admin@material.test'); await pg.fill('#password', 'Test@12345'); await pg.keyboard.press('Enter');
  await pg.waitForURL((x) => !x.pathname.startsWith('/login')); await pg.waitForLoadState('networkidle');
  await pg.goto(B + '/products/new', { waitUntil: 'networkidle' });
  const opts = await pg.locator('label:has-text("Category") + div select, select').filter({ has: pg.locator('option', { hasText: 'No category' }) }).first().locator('option').allTextContents();
  ok(opts.join('|') === 'No category|Steel items', 'product form categories: ' + opts.join(' | '));
  await pg.screenshot({ path: path.join(shots, 'product-form-cats.png'), clip: { x: 260, y: 150, width: 1100, height: 450 } });
  await pg.goto(B + '/users', { waitUntil: 'networkidle' });
  ok((await pg.locator('text=/Logins used: \\d+ of 5/').count()) === 1, 'Users page shows: ' + (await pg.locator('text=/Logins used/').first().textContent()));
  await pg.goto(B + '/products', { waitUntil: 'networkidle' });
  const filt = await pg.locator('select').first().locator('option').allTextContents();
  ok(!filt.some((o) => /mineral/i.test(o)), 'product list filter has no mineral water: ' + filt.join(' | '));
  console.log('  page errors:', errs.length ? errs : 'none');
  await browser.close();
})().catch((e) => { console.error('FAILED', e.message.split('\n')[0]); process.exit(1); });
