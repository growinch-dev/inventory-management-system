// Web: super admin org control (users, login on/off, sub-org allowance) + company admin sub-organizations.
const { chromium } = require('playwright-core');
const path = require('path');
const B = require('../lib/env').B;
const shots = path.join(require('../lib/env').OUT, 'shots');
const call = async (method, url, token, body, tenantId) => {
  const h = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = 'Bearer ' + token;
  if (tenantId) h['X-Tenant-Id'] = tenantId;
  const r = await fetch(B + '/api' + url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  return { s: r.status, j };
};
const login = async (email, password) => (await call('POST', '/auth/login', null, { email, password }));
const n = (r) => (Array.isArray(r.j.data) ? r.j.data.length : '?');
const ok = (cond, msg) => { console.log(`  ${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) process.exitCode = 1; };

(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  const sa = (await login('owner@growinch.test', 'Super@12345')).j.token;
  console.log('== Super admin: organizations');
  const beta = await call('POST', '/admin/tenants', sa, { companyName: 'Beta Traders', adminName: 'Beta Admin', adminEmail: 'admin@beta.test', adminPassword: 'Test@12345' });
  ok(beta.s === 201, 'create a second organization (Beta Traders)');
  let tenants = (await call('GET', '/admin/tenants', sa)).j.data;
  const A = tenants.find((t) => t.name === 'Alpha Water Co').id;
  const Bt = tenants.find((t) => t.name === 'Beta Traders').id;

  console.log('== Super admin: users of an organization');
  const mk = await call('POST', `/admin/tenants/${A}/users`, sa, { name: 'Alpha Manager', email: 'manager@alpha.test', password: 'Test@12345', role: 'manager' });
  ok(mk.s === 201, 'create manager login for Alpha');
  ok((await call('POST', `/admin/tenants/${A}/users`, sa, { name: 'x', email: 'manager@alpha.test', password: 'Test@12345' })).s === 400, 'same email twice is refused');
  const users = (await call('GET', `/admin/tenants/${A}/users`, sa)).j.data;
  ok(users.length === 2, `Alpha users listed: ${users.map((u) => u.email + '/' + u.role).join(', ')}`);
  const mid = mk.j.data.id;
  ok((await call('PUT', `/admin/users/${mid}`, sa, { password: 'NewPass@123' })).s === 200 && (await login('manager@alpha.test', 'NewPass@123')).s === 200, 'reset password, user signs in with the new one');
  await call('PUT', `/admin/users/${mid}`, sa, { isActive: false });
  ok((await login('manager@alpha.test', 'NewPass@123')).s === 401, 'login switched off -> cannot sign in');
  await call('PUT', `/admin/users/${mid}`, sa, { isActive: true });
  ok((await login('manager@alpha.test', 'NewPass@123')).s === 200, 'login switched on again -> signs in');
  const owner = users.find((u) => u.isOwner);
  ok((await call('PUT', `/admin/users/${owner.id}`, sa, { isActive: false })).s === 400, 'owner cannot be switched off (switch the organization off instead)');

  console.log('== Sub-organizations');
  const ad = (await login('admin@alpha.test', 'Test@12345')).j.token;
  const mg = (await login('manager@alpha.test', 'NewPass@123')).j.token;
  let fam = (await call('GET', '/tenant/organizations', ad)).j.data;
  ok(fam.limit === 0 && !fam.canCreate, 'not allowed by default');
  ok((await call('POST', '/tenant/organizations', ad, { name: 'Alpha Unit 2' })).s === 403, 'admin cannot create one yet');
  ok((await call('PUT', `/admin/tenants/${A}/sub-org-limit`, sa, { limit: 1 })).s === 200, 'super admin allows 1');
  const sub = await call('POST', '/tenant/organizations', ad, { name: 'Alpha Unit 2', gstNumber: '33ABCDE1234F1Z5' });
  ok(sub.s === 201, 'admin creates "Alpha Unit 2"');
  ok((await call('POST', '/tenant/organizations', ad, { name: 'Alpha Unit 3' })).s === 403, 'second one refused (limit 1)');
  ok((await call('POST', '/tenant/organizations', mg, { name: 'x' })).s === 403, 'manager cannot create one');
  const S = String(sub.j.data.id);
  fam = (await call('GET', '/tenant/organizations', ad)).j.data;
  ok(fam.subs.length === 1, `admin sees: ${fam.main.name} + ${fam.subs.map((s) => s.name)}`);

  const mainProducts = n(await call('GET', '/products', ad));
  ok(n(await call('GET', '/products', ad, null, S)) === 0, `sub-org inventory is separate (main has ${mainProducts} products, sub has 0)`);
  ok(n(await call('GET', '/categories', ad, null, S)) === 0, 'sub-org starts with no categories (each organization adds its own)');
  await call('POST', '/categories', ad, { name: 'Bottles', value: 'bottles', type: 'finished_good' }, S);
  const cat = (await call('GET', '/categories', ad, null, S)).j.data[0];
  const p = await call('POST', '/products', ad, { name: 'Unit2 Bottle', sku: 'U2-001', category: cat.value || cat.name, unitPrice: 20, type: 'finished_good' }, S);
  ok(p.s === 201, 'add a product inside the sub-org' + (p.s !== 201 ? ' -> ' + JSON.stringify(p.j).slice(0, 150) : ''));
  ok(n(await call('GET', '/products', ad, null, S)) === 1 && n(await call('GET', '/products', ad)) === mainProducts, 'product is only in the sub-org');
  const bad = (await login('admin@beta.test', 'Test@12345')).j.token;
  ok(n(await call('GET', '/products', bad, null, S)) === 0 && (await call('GET', '/auth/me', bad, null, S)).j.tenant?.name === 'Beta Traders', "another company's admin cannot open Alpha's sub-org");
  ok((await call('GET', '/auth/me', mg, null, S)).j.tenant?.name === 'Alpha Water Co', 'Alpha manager cannot switch into the sub-org');
  ok((await call('GET', '/auth/me', sa, null, S)).j.tenant?.name === 'Alpha Unit 2', 'super admin can open the sub-org');

  console.log('== Super admin: organization login on / off');
  await call('PUT', `/admin/tenants/${A}/status`, sa, { isActive: false });
  const blocked = await call('GET', '/products', ad);
  ok(blocked.s === 401 && blocked.j.code === 'ORG_DISABLED', 'Alpha admin already signed in is signed out');
  ok((await login('admin@alpha.test', 'Test@12345')).s === 401, 'Alpha cannot sign in');
  tenants = (await call('GET', '/admin/tenants', sa)).j.data;
  ok(tenants.find((t) => String(t.id) === S).isActive === false, 'its sub-organization is switched off too');
  ok((await login('admin@beta.test', 'Test@12345')).s === 200, 'other organizations are not affected');
  await call('PUT', `/admin/tenants/${A}/status`, sa, { isActive: true });
  ok((await login('admin@alpha.test', 'Test@12345')).s === 200, 'switched on again -> Alpha signs in');

  // ---------------- UI (web browser) ----------------
  const browser = await chromium.launch({ executablePath: require('../lib/env').CHROME });
  const errs = [];
  const page = async (w = 1366) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errs.push(e.message));
    return pg;
  };
  const uiLogin = async (pg, email, pw) => {
    await pg.goto(B + '/login', { waitUntil: 'networkidle' });
    await pg.fill('#email', email); await pg.fill('#password', pw); await pg.keyboard.press('Enter');
    await pg.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await pg.waitForLoadState('networkidle'); await pg.waitForTimeout(1500); await pg.waitForLoadState('networkidle');
  };
  console.log('== UI: super admin (web)');
  const s1 = await page();
  await uiLogin(s1, 'owner@growinch.test', 'Super@12345');
  await s1.goto(B + '/admin/organizations', { waitUntil: 'networkidle' });
  await s1.waitForTimeout(800);
  await s1.screenshot({ path: path.join(shots, 'org-cards.png'), fullPage: true });
  const titles = await s1.locator('h3').allTextContents();
  ok(titles.indexOf('Alpha Unit 2') === titles.indexOf('Alpha Water Co') + 1, 'sub-org card is shown right after its main company');
  const alphaCard = s1.locator('div.rounded-2xl, div[class*="card"]').filter({ has: s1.locator('h3', { hasText: /^Alpha Water Co$/ }) }).last();
  await s1.locator('button:has-text("Users")').nth(titles.filter((t) => ['Alpha Water Co', 'Alpha Unit 2', 'Beta Traders'].includes(t)).indexOf('Alpha Water Co')).click();
  await s1.waitForSelector('text=Add a login');
  await s1.waitForTimeout(600);
  await s1.screenshot({ path: path.join(shots, 'org-users.png') });
  ok((await s1.locator('table tbody tr').count()) === 2, 'Users window lists Alpha logins');
  await s1.keyboard.press('Escape');
  void alphaCard;

  console.log('== UI: Alpha admin (web)');
  const a1 = await page();
  await uiLogin(a1, 'admin@alpha.test', 'Test@12345');
  const sel = a1.locator('select[aria-label="Organization whose data you are viewing"]');
  ok((await sel.count()) === 1, 'Viewing box shown: ' + (await sel.locator('option').allTextContents()).join(' | '));
  const side = (await a1.locator('nav[aria-label="Sidebar navigation"] a').allTextContents()).map((x) => x.trim());
  ok(side.includes('Sub-organizations'), 'Sub-organizations in the menu');
  await a1.click('nav[aria-label="Sidebar navigation"] a:has-text("Sub-organizations")');
  await a1.waitForLoadState('networkidle'); await a1.waitForTimeout(600);
  await a1.screenshot({ path: path.join(shots, 'suborgs-page.png') });
  await sel.selectOption({ label: '↳ Alpha Unit 2' });
  await a1.waitForLoadState('networkidle'); await a1.waitForTimeout(1500);
  await a1.goto(B + '/products', { waitUntil: 'networkidle' }); await a1.waitForTimeout(800);
  const rows = await a1.locator('table tbody tr').allTextContents();
  ok(rows.length === 1 && rows[0].includes('Unit2 Bottle'), 'in Alpha Unit 2 the Products page shows only its own product');
  ok((await a1.locator('aside').first().innerText()).includes('Alpha Unit 2'), 'sidebar shows Alpha Unit 2');
  await a1.screenshot({ path: path.join(shots, 'suborg-products.png') });
  // walk the main pages for errors
  for (const u of ['/', '/raw-materials', '/categories', '/customers', '/vendors', '/purchase-orders', '/production', '/invoices', '/delivery-challans', '/pos', '/movements', '/expenses', '/payments', '/receipts', '/investments', '/salaries', '/reports', '/users', '/settings', '/sub-organizations']) {
    await a1.goto(B + u, { waitUntil: 'networkidle' }).catch(() => {});
  }
  const m1 = await page(390);
  await uiLogin(m1, 'admin@alpha.test', 'Test@12345');
  await m1.screenshot({ path: path.join(shots, 'mobile-admin.png') });
  const overflow = await m1.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  ok(!overflow, 'phone width: no sideways scrolling');
  console.log('\npage errors:', errs.length ? errs.slice(0, 5) : 'none');
  await browser.close();
})().catch((e) => { console.error('FAILED', e.stack.split('\n').slice(0, 3).join(' | ')); process.exit(1); });
