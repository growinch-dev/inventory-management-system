// Product limit per organization, set by the super admin.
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
let n = 0;
const product = (t, extra = {}) => { n += 1; return call('POST', '/products', t, { name: 'Item ' + n, sku: 'IT-' + n, unitPrice: 10, ...extra }); };

(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  const sa = await login('owner@growinch.test', 'Super@12345');
  const c = await call('POST', '/admin/tenants', sa, { companyName: 'Gamma Stores', adminName: 'G Admin', adminEmail: 'admin@gamma.test', adminPassword: 'Test@12345', productLimit: 2 });
  ok(c.s === 201, 'super admin creates "Gamma Stores" with max 2 products');
  const T = (await call('GET', '/admin/tenants', sa)).j.data.find((t) => t.name === 'Gamma Stores');
  const ad = await login('admin@gamma.test', 'Test@12345');

  console.log('== Max 2 products');
  ok((await product(ad)).s === 201 && (await product(ad)).s === 201, 'products 1 and 2 added');
  const third = await product(ad);
  ok(third.s === 403 && third.j.code === 'PRODUCT_LIMIT', '3rd refused: ' + third.j.message);
  ok((await product(ad, { productType: 'raw_material' })).s === 201, 'raw material still allowed (not counted)');
  const card = (await call('GET', '/admin/tenants', sa)).j.data.find((t) => t.id === T.id);
  ok(card.productLimit === 2 && card.limitedProductCount === 2, `card shows ${card.limitedProductCount} added of ${card.productLimit}`);

  console.log('== Not allowed');
  ok((await call('PUT', `/admin/tenants/${T.id}/product-limit`, sa, { limit: -1 })).s === 200, 'super admin sets "Not allowed"');
  const blocked = await product(ad);
  ok(blocked.s === 403 && /not enabled/.test(blocked.j.message), 'adding refused: ' + blocked.j.message);
  ok((await call('GET', '/products', ad)).j.data.length >= 2, 'existing products still visible');
  const firstId = (await call('GET', '/products', ad)).j.data[0]._id;
  ok((await call('PUT', `/products/${firstId}`, ad, { unitPrice: 12 })).s === 200, 'existing products can still be edited');

  console.log('== No limit');
  ok((await call('PUT', `/admin/tenants/${T.id}/product-limit`, sa, { limit: 0 })).s === 200 && (await product(ad)).s === 201, '"No limit" -> adding works again');

  // UI with "Not allowed"
  await call('PUT', `/admin/tenants/${T.id}/product-limit`, sa, { limit: -1 });
  const browser = await chromium.launch({ executablePath: require('../lib/env').CHROME });
  const p = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(B + '/login', { waitUntil: 'networkidle' });
  await p.fill('#email', 'admin@gamma.test'); await p.fill('#password', 'Test@12345'); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login')); await p.waitForTimeout(1200);
  await p.goto(B + '/products', { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
  const btn = p.locator('main button:has-text("Add Product")').first();
  ok(await btn.isDisabled(), 'Products page: Add Product disabled');
  ok((await p.locator('text=Adding products: not enabled').count()) === 1, 'Products page explains: "Adding products: not enabled"');
  await p.screenshot({ path: path.join(shots, 'products-blocked.png'), clip: { x: 260, y: 64, width: 1106, height: 200 } });
  const s = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  await s.goto(B + '/login', { waitUntil: 'networkidle' });
  await s.fill('#email', 'owner@growinch.test'); await s.fill('#password', 'Super@12345'); await s.keyboard.press('Enter');
  await s.waitForURL((u) => !u.pathname.startsWith('/login')); await s.waitForTimeout(1500);
  await s.goto(B + '/admin/organizations', { waitUntil: 'networkidle' }); await s.waitForTimeout(800);
  const sel = s.locator(`select#pl-${T.id}`);
  ok((await sel.locator('option:checked').textContent()) === 'Not allowed', 'Organizations card shows Products: Not allowed');
  await sel.selectOption({ label: 'Max 50' }); await s.waitForTimeout(800);
  const after = (await call('GET', '/admin/tenants', sa)).j.data.find((t) => t.id === T.id);
  ok(after.productLimit === 50, 'changing it on the card saves Max 50');
  await s.screenshot({ path: path.join(shots, 'org-product-limit.png') });
  console.log('  page errors:', errs.length ? errs : 'none');
  await browser.close();
})().catch((e) => { console.error('FAILED', e.message.split('\n')[0]); process.exit(1); });
