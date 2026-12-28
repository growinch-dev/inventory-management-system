// Stock per warehouse, transfers, Warehouses and Vendors: the bugs of the second QA report of 28 December 2026 stay fixed.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const { B, OUT, CHROME } = require('../lib/env');
const shots = path.join(OUT, 'shots');
fs.mkdirSync(shots, { recursive: true });
const call = async (method, url, token, body, tenantId) => {
  const h = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = 'Bearer ' + token;
  if (tenantId) h['X-Tenant-Id'] = tenantId;
  const r = await fetch(B + '/api' + url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => ({})) };
};
const ok = (c, m) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1; };
const PW = 'Test@12345';

(async () => {
  const sa = (await call('POST', '/auth/login', null, { email: 'owner@growinch.test', password: 'Super@12345' })).j.token;
  const org = async (companyName, slug, countryCode) => {
    await call('POST', '/admin/tenants', sa, { companyName, slug, adminName: 'QA Admin', adminEmail: `admin@${slug}.test`, adminPassword: PW, countryCode, userLimit: 5 });
    const o = (await call('GET', '/admin/tenants', sa)).j.data.find((x) => x.slug === slug);
    await call('PUT', `/admin/tenants/${o.id}/modules`, sa, { warehouses: true, labels: true });
    return (await call('POST', '/auth/login', null, { email: `admin@${slug}.test`, password: PW })).j.token;
  };
  const t = await org('QA Demo', 'qa-demo', 'AE');
  const warehouse = async (code, name) => (await call('POST', '/warehouses', t, { code, name, type: 'distribution', address: { city: 'Dubai', state: 'Dubai' } })).j.data;
  const A = await warehouse('WA', 'QA Warehouse A with a long name'); const Bw = await warehouse('WB', 'QA Warehouse B with a long name'); const C = await warehouse('WC', 'QA Warehouse C');
  ok(A && Bw && C && A.address.country === 'United Arab Emirates', 'warehouses get the country of the organization: ' + A?.address.country);
  const product = async (name, quantity, home) => (await call('POST', '/products', t, { name, unitPrice: 10, quantity, ...(home && { warehouseRef: home._id }) })).j.data;
  const total = async (p) => (await call('GET', `/products/${p._id}`, t)).j.data.quantity;
  const at = async (w, p) => (await call('GET', `/transfers/products?warehouse=${w._id}`, t)).j.data?.find((x) => x._id === p._id)?.available || 0;
  const places = async (p) => [await at(A, p), await at(Bw, p), await at(C, p)].join('/');
  const create = (from, to, items, extra) => call('POST', '/transfers', t, { fromWarehouse: from._id, toWarehouse: to._id, items: items.map(([p, quantity]) => ({ product: p._id, quantity })), ...extra });
  const act = (tr, what, body = {}) => call('PUT', `/transfers/${tr.j.data._id}/${what}`, t, body);
  const receive = (tr, items) => act(tr, 'receive', { receivedItems: items.map(([p, receivedQuantity]) => ({ product: p._id, receivedQuantity })) });

  console.log('== Stock per warehouse');
  const one = await product('Transfer item', 4, A);
  let tr = await create(A, Bw, [[one, 2]]);
  await act(tr, 'ship'); ok(await places(one) === '2/0/0' && await total(one) === 2, 'shipped 2 of 4: A keeps 2, 2 on their way');
  let r = await receive(tr, [[one, 2]]);
  ok(r.j.data?.status === 'completed' && await places(one) === '2/2/0' && await total(one) === 4, `transfer 2 of 4: A has 2, B has 2 (${await places(one)}, total ${await total(one)})`);
  tr = await create(Bw, C, [[one, 1]]); await act(tr, 'ship'); await receive(tr, [[one, 1]]);
  ok(await places(one) === '2/1/1', `then 1 from B to C: ${await places(one)}`);
  ok((await create(Bw, A, [[one, 2]])).s === 400, 'B cannot send 2 when it has 1');
  const detail = (await call('GET', `/warehouses/${Bw._id}`, t)).j.data;
  ok(detail.stats.productCount === 1 && detail.stats.totalQuantity === 1 && detail.stats.stockValue === 10, 'warehouse B counts only its own stock');
  const inv = (await call('GET', '/reports/inventory', t)).j.data?.byWarehouse || [];
  ok(inv.reduce((s, w) => s + w.totalQuantity, 0) === 4 && inv.length === 3, 'inventory report splits the stock by warehouse: ' + inv.map((w) => `${w.name} ${w.totalQuantity}`).join(', '));
  await call('POST', `/products/${one._id}/stock`, t, { type: 'out', quantity: 3, reason: 'damage' });
  const left = (await places(one)).split('/').map(Number);
  ok(await total(one) === 1 && left.reduce((a, b) => a + b, 0) === 1, `3 taken out: the warehouses still add up to the total (${left.join('/')})`);
  ok((await call('DELETE', `/warehouses/${Bw._id}`, t)).s === 400, 'a warehouse with stock cannot be deleted');
  const whole = await product('Whole item', 5, A);
  tr = await create(A, Bw, [[whole, 5]]); await act(tr, 'ship'); await receive(tr, [[whole, 5]]);
  const moved = (await call('GET', `/products/${whole._id}`, t)).j.data;
  ok(await places(whole) === '0/5/0' && String(moved.warehouseRef?._id || moved.warehouseRef) === Bw._id, 'when everything moves, the product belongs to the new warehouse');
  await call('PUT', `/products/${whole._id}`, t, { warehouseStock: [{ warehouse: C._id, quantity: 5 }] });
  ok(await places(whole) === '0/5/0', 'editing a product cannot change where its stock is');
  const loose = await product('No warehouse', 6);
  tr = await create(A, Bw, [[loose, 2]]); await act(tr, 'ship'); await receive(tr, [[loose, 2]]);
  ok(await places(loose) === '4/2/0', `a product without warehouse belongs to the one it leaves: ${await places(loose)}`);

  console.log('== Shipping is all or nothing');
  const x = await product('Item X', 10, A); const y = await product('Item Y', 10, A);
  ok((await create(A, Bw, [[x, 6], [x, 6]])).s === 400, 'two lines of 6 with 10 in stock are refused');
  tr = await create(A, Bw, [[x, 6], [y, 6]]);
  await call('POST', `/products/${y._id}/stock`, t, { type: 'out', quantity: 8, reason: 'damage' });
  const moves = async () => (await call('GET', '/movements?limit=1', t)).j.pagination.total;
  const before = await moves();
  r = await act(tr, 'ship');
  const state = (await call('GET', `/transfers/${tr.j.data._id}`, t)).j.data.status;
  ok(r.s === 400 && /Insufficient stock for Item Y/.test(r.j.message) && await total(x) === 10 && await total(y) === 2 && state === 'pending' && await moves() === before, `failed shipment changes nothing (X ${await total(x)}, Y ${await total(y)}, ${state})`);
  await act(tr, 'cancel'); ok(await total(x) === 10, 'cancelled: the stock is complete');
  tr = await create(A, Bw, [[x, 4]]);
  let both = await Promise.all([act(tr, 'ship'), act(tr, 'ship'), act(tr, 'ship')]);
  ok(both.filter((b) => b.s === 200).length === 1 && await total(x) === 6, `three clicks on Ship at once take the stock once (${both.map((b) => b.s).join(',')}, ${await total(x)} left)`);
  both = await Promise.all([receive(tr, [[x, 4]]), receive(tr, [[x, 4]])]);
  ok(both.filter((b) => b.s === 200).length === 1 && await total(x) === 10, `two clicks on Receive add it once (${await total(x)})`);
  const [t1, t2] = [await create(A, Bw, [[x, 5]]), await create(A, C, [[x, 5]])];
  both = await Promise.all([act(t1, 'ship'), act(t2, 'ship')]);
  ok(both.filter((b) => b.s === 200).length === 1 && await total(x) === 5, `two transfers of the same stock at once: only one ships (${await total(x)})`);

  console.log('== Receiving in parts');
  const part = await product('Part item', 10, A);
  tr = await create(A, Bw, [[part, 6]]); await act(tr, 'ship');
  r = await receive(tr, [[part, 2]]); ok(r.j.data?.status === 'partial' && await places(part) === '4/2/0', `2 of 6 received: ${r.j.data?.status}, ${await places(part)}`);
  ok((await receive(tr, [[part, 5]])).s === 400 && (await receive(tr, [[part, -1]])).s === 400 && (await receive(tr, [[part, 0]])).s === 400 && await total(part) === 6, 'more than sent, negative and nothing are refused');
  r = await receive(tr, [[part, 4]]); ok(r.j.data?.status === 'completed' && await places(part) === '4/6/0', `the rest received: ${r.j.data?.status}, ${await places(part)}`);
  ok((await create(A, Bw, [[part, 1]], { expectedDeliveryDate: '2020-01-01' })).s === 400, 'a delivery date in 2020 is refused');

  const browser = await chromium.launch({ executablePath: CHROME });
  const errs = [];
  const open = async (slug, url) => {
    const p = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(B + '/login', { waitUntil: 'networkidle' });
    await p.fill('#email', `admin@${slug}.test`); await p.fill('#password', PW); await p.keyboard.press('Enter');
    await p.waitForURL((u) => !u.pathname.startsWith('/login')); await p.waitForLoadState('networkidle');
    p.open = async (x2) => { await p.goto(`${B}/${slug}${x2}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(400); };
    await p.open(url); return p;
  };
  const shot = (p, name) => p.screenshot({ path: path.join(shots, `wv-${name}.png`) });

  console.log('== Vendors');
  const vendors = async (tk) => (await call('GET', '/customers?isVendor=true&limit=100', tk)).j.data;
  let p = await open('qa-demo', '/vendors');
  const dlg = p.locator('[role="dialog"]');
  const addVendor = async (page, v) => {
    await page.locator('button:has-text("Add Vendor")').first().click();
    for (const [k, val] of Object.entries(v)) await page.fill('#' + k, val);
    await page.locator('[role="dialog"] button[type="submit"]').click(); await page.waitForTimeout(900);
  };
  const names = [['+971501234567', '100123456700003'], ['0501234567', ''], ['+97142345678', '100-1234-5670-0003']];
  for (const [i, [phone, gstNumber]] of names.entries()) { await addVendor(p, { name: 'UAE Vendor ' + i, phone, gstNumber }); ok((await vendors(t)).some((v) => v.name === 'UAE Vendor ' + i && v.phone === phone), `UAE phone ${phone}${gstNumber && ' and TRN ' + gstNumber} saved`); }
  await addVendor(p, { name: 'Wrong', phone: 'notaphone', gstNumber: '123', pincode: 'abc' });
  const errsOf = (await dlg.locator('[role="alert"]').allInnerTexts());
  ok(errsOf.length === 3 && errsOf.some((e) => e.includes('TRN (15 digits)')) && !errsOf.join().includes('Indian'), 'wrong numbers show an error at the field: ' + errsOf.join(' | '));
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  await addVendor(p, { name: 'uae vendor 0', phone: '+971501234567' });
  ok((await p.locator('body').innerText()).includes('Vendor already exists') && (await vendors(t)).length === 3, 'a duplicate asks first'); await shot(p, 'duplicate');
  await p.click('button:has-text("Save anyway")'); await p.waitForTimeout(900); ok((await vendors(t)).length === 4, '"Save anyway" saves it');
  await call('POST', '/customers', t, { name: 'Real customer', phone: '0501111111' });
  await p.open('/customers'); const list = await p.locator('main').innerText();
  ok(list.includes('Real customer') && !/uae vendor/i.test(list), 'vendors are not in the Customers list');
  const inT = await org('India Org', 'india-org', 'IN');
  const pi = await open('india-org', '/vendors');
  await addVendor(pi, { name: 'Bad', phone: '0501234567' }); ok((await vendors(inT)).length === 0 && (await pi.locator('[role="alert"]').first().innerText()).includes('Indian mobile'), 'India still checks Indian mobile numbers');
  await pi.fill('#phone', '9876543210'); await pi.fill('#gstNumber', '07AABCM1234A1Z5'); await pi.fill('#pincode', '628501'); await pi.locator('[role="dialog"] button[type="submit"]').click(); await pi.waitForTimeout(900);
  ok((await vendors(inT)).length === 1, 'Indian mobile, GSTIN and pincode are saved');

  console.log('== Warehouses');
  await p.open('/warehouses');
  ok(await p.getByLabel('Grid view').count() === 1 && await p.getByLabel('List view').count() === 1, 'view buttons have labels');
  await p.locator('button:has-text("View Details")').first().click(); await p.waitForTimeout(700);
  const text = await dlg.innerText();
  ok(await dlg.locator('input').count() === 0 && text.includes('Stock in this warehouse') && text.includes('Part item'), 'View Details shows the warehouse and its stock, not the form'); await shot(p, 'details');
  await p.keyboard.press('Escape');
  await p.locator('button:has-text("Add Warehouse")').first().click();
  ok(await p.inputValue('#country') === 'United Arab Emirates', 'the form proposes the country of the organization');
  for (const [k, v] of Object.entries({ code: 'WD', name: 'QA D', city: 'Dubai', state: 'Dubai', contactPhone: 'notaphone', pincode: 'abc', weekdayOpen: '18:00', weekdayClose: '09:00' })) await p.fill('#' + k, v);
  await dlg.locator('button[type="submit"]').click(); await p.waitForTimeout(400);
  ok(await dlg.locator('[role="alert"]').count() === 3, 'wrong phone, pincode and hours are refused: ' + (await dlg.locator('[role="alert"]').allInnerTexts()).join(' | '));
  for (const [k, v] of Object.entries({ contactPhone: '+97142345678', pincode: '00000', weekdayOpen: '09:00', weekdayClose: '18:00' })) await p.fill('#' + k, v);
  await dlg.locator('button[type="submit"]').click(); await p.waitForTimeout(900);
  await p.getByLabel('List view').click(); await p.waitForTimeout(300);
  ok((await p.locator('tr:has-text("QA D")').innerText()).includes('+97142345678'), 'the list shows the phone without a contact name');

  console.log('== Transfers in the browser');
  tr = await create(A, Bw, [[part, 3]]); await act(tr, 'ship');
  await p.open('/transfers');
  const row = p.locator(`tr:has-text("${tr.j.data.transferNumber}")`);
  await row.locator('button[aria-label="Open actions menu"]').click(); await p.locator('[role="menuitem"]:has-text("Receive")').click(); await p.waitForTimeout(600);
  await p.getByLabel('Received quantity of Part item').fill('1'); await shot(p, 'receive');
  await dlg.locator('button[type="submit"]').click(); await p.waitForTimeout(900);
  ok((await row.innerText()).includes('Partial') && await places(part) === '1/7/0', `1 of 3 received in the browser: ${await places(part)}`);
  await p.locator('main button:has-text("Transfer")').first().click(); await p.getByLabel('Expected Delivery').fill('2020-01-01');
  ok(!(await p.getByLabel('Expected Delivery').evaluate((e) => e.checkValidity())), 'the form refuses a delivery date in the past'); await p.keyboard.press('Escape');

  console.log('== Screen widths');
  for (const width of [375, 812, 1050, 1529]) {
    await p.setViewportSize({ width, height: 800 });
    for (const url of ['/warehouses', '/vendors', '/transfers']) {
      await p.open(url);
      const bad = await p.evaluate(() => [...document.querySelectorAll('main h3, main button')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && !e.closest('table') && (b.right > window.innerWidth + 1 || e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2); }).map((e) => e.innerText.slice(0, 20)));
      ok((await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0 && !bad.length, `${width}px ${url}: fits, names complete ${bad.slice(0, 3).join(' | ')}`);
      await shot(p, `${width}${url.replace('/', '-')}`);
    }
    if (width >= 1050) ok(await p.evaluate(() => { const e = document.querySelector('main table').parentElement; return e.scrollWidth <= e.clientWidth + 1; }), `${width}px: transfers table without sideways scrolling`);
    await p.locator('main tbody button').first().click(); await p.waitForTimeout(600);
    ok(await dlg.evaluate((d) => { const box = d.firstElementChild.getBoundingClientRect(); return [...d.querySelectorAll('p, td, button')].every((e) => { const b = e.getBoundingClientRect(); return b.left >= box.left - 1 && b.right <= box.right + 1; }); }), `${width}px: transfer details complete`);
    if (width === 375) await shot(p, '375-transfer-details');
    if (width === 375) {
      await p.open('/warehouses'); await p.locator('button:has-text("Add Warehouse")').first().click(); await p.waitForTimeout(300);
      ok((await p.locator('#weekdayOpen').boundingBox()).width > 200, '375px: opening hours have the full width');
    }
  }
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join(' | '));
  await Promise.race([browser.close(), new Promise((res) => setTimeout(res, 5000))]);
  process.exit(process.exitCode || 0); // some Chrome versions never report that they closed
})().catch((e) => { console.log('FAILED ' + e.stack); process.exit(1); });
