// Every module's main form, filled and SAVED in the browser like a user does it, then checked in the
// database (through the API): what the screen sends must be what gets stored.
const path = require('path');
const { chromium } = require('playwright-core');
const { B, CHROME, OUT } = require('../lib/env');

let T;
const api = async (method, url, body) => {
  const r = await fetch(B + '/api' + url, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + T }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  return j.data;
};
const rows = (d) => (Array.isArray(d) ? d : d?.items || d?.docs || []);
const ok = (c, m) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1; };
const near = (a, b) => Math.abs(Number(a) - Number(b)) < 0.01;
const stamp = Date.now().toString().slice(-5);

(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  T = (await (await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'owner@click.test', password: 'Test@12345' }) })).json()).token;
  const browser = await chromium.launch({ executablePath: CHROME });
  const p = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('dialog', (d) => d.accept().catch(() => {}));
  await p.goto(B + '/login', { waitUntil: 'networkidle' });
  await p.fill('#email', 'owner@click.test'); await p.fill('#password', 'Test@12345'); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login')); await p.waitForTimeout(1000);

  // ---- helpers ----
  const open = async (url) => { await p.goto(B + url, { waitUntil: 'networkidle' }); await p.waitForTimeout(500); };
  const scope = () => p.locator('[role="dialog"]').last();
  const inDialog = async () => (await p.locator('[role="dialog"]').count()) > 0;
  // the box right after a label with this text (works with or without htmlFor)
  const field = async (label, root) => {
    const r = root || ((await inDialog()) ? scope() : p.locator('main'));
    const esc = label.replace(/"/g, '\\"');
    return r.locator(`xpath=.//label[starts-with(normalize-space(.), "${esc}")]/following::*[self::input[not(@type="hidden") and not(@type="checkbox")] or self::select or self::textarea][1]`).first();
  };
  const fill = async (label, value) => { const f = await field(label); await f.fill(String(value)); };
  const pick = async (label, re) => {
    const f = await field(label);
    const opts = await f.locator('option').evaluateAll((os) => os.map((o) => [o.value, o.textContent.trim()]));
    const hit = opts.find(([v, t]) => v && (re instanceof RegExp ? re.test(t) : t === re));
    if (!hit) throw new Error(`no option ${re} in "${label}" (${opts.map((o) => o[1]).slice(0, 8).join(', ')})`);
    await f.selectOption(hit[0]);
  };
  const clickAdd = async (re) => { await p.locator('main button').filter({ hasText: re }).first().click(); await p.waitForTimeout(500); };
  // press the save button and return the API answer for the write it makes
  const save = async (btn, urlPart) => {
    const root = (await inDialog()) ? scope() : p.locator('main');
    const b = btn ? root.locator('button').filter({ hasText: btn }).last() : root.locator('button[type="submit"]').last();
    const [resp] = await Promise.all([
      p.waitForResponse((r) => r.url().includes('/api/' + urlPart) && ['POST', 'PUT', 'PATCH'].includes(r.request().method()), { timeout: 15000 }).catch(() => null),
      b.click(),
    ]);
    const j = resp ? await resp.json().catch(() => ({})) : {};
    await p.waitForTimeout(700);
    return { status: resp ? resp.status() : 0, data: j.data, message: j.message };
  };
  const step = async (name, fn) => {
    console.log('== ' + name);
    try { await fn(); } catch (e) { ok(false, `${name}: ${e.message.split('\n')[0].slice(0, 200)}`); await p.screenshot({ path: path.join(OUT, 'shots', `forms-save-${name.replace(/\W+/g, '-')}.png`) }).catch(() => {}); }
    await p.keyboard.press('Escape').catch(() => {});
  };

  const prod = async (re) => rows(await api('GET', '/products?limit=200')).find((x) => re.test(x.name));
  const can = await prod(/20 Litre Water Can/);
  const preform = await prod(/PET Preform/);
  const case1l = await prod(/1 Litre \(Case/);

  await step('Categories', async () => {
    await open('/categories'); await clickAdd(/Add/);
    await fill('Category Name', 'Juice ' + stamp);
    const r = await save(null, 'categories');
    ok(r.status === 201, `category saved (HTTP ${r.status} ${r.message || ''})`);
    ok(rows(await api('GET', '/categories')).some((c) => c.name === 'Juice ' + stamp), 'category is in the list');
  });

  let vendorName;
  await step('Customers', async () => {
    await open('/customers'); await clickAdd(/Add Customer/);
    await fill('Customer Name', 'Anbu Traders ' + stamp); await fill('Phone', '9876500001'); await fill('City', 'Madurai'); await fill('State', 'Tamil Nadu');
    const r = await save(null, 'customers');
    ok(r.status === 201, `customer saved (HTTP ${r.status} ${r.message || ''})`);
    const c = rows(await api('GET', '/customers?limit=200')).find((x) => x.name === 'Anbu Traders ' + stamp);
    ok(c && c.phone === '9876500001' && c.billingAddress?.city === 'Madurai', `phone and city stored (${c?.phone}, ${c?.billingAddress?.city})`);
  });

  await step('Vendors', async () => {
    await open('/vendors'); await clickAdd(/Add Vendor/);
    vendorName = 'Preform House ' + stamp;
    await fill('Vendor Name', vendorName); await fill('Phone', '9876500002');
    const r = await save(null, 'customers');
    ok(r.status === 201, `vendor saved (HTTP ${r.status} ${r.message || ''})`);
  });

  await step('Warehouses', async () => {
    await open('/warehouses'); await clickAdd(/Add Warehouse/);
    await fill('Warehouse Code', 'W' + stamp.slice(-3)); await pick('Type', /./); await fill('Warehouse Name', 'North Depot ' + stamp); await fill('City', 'Salem'); await fill('State', 'Tamil Nadu');
    const r = await save(null, 'warehouses');
    ok(r.status === 201, `warehouse saved (HTTP ${r.status} ${r.message || ''})`);
  });

  await step('Products (edit)', async () => {
    await open(`/products/${can._id}/edit`);
    const price = await field('Unit Price');
    await price.fill('38');
    const r = await save(/Update|Save/, 'products');
    ok(r.status === 200, `product updated (HTTP ${r.status} ${r.message || ''})`);
    ok((await api('GET', `/products/${can._id}`)).unitPrice === 38, 'new price stored: 38');
  });

  await step('Purchases', async () => {
    const before = (await api('GET', `/products/${preform._id}`)).quantity;
    await open('/purchase-orders/new');
    await pick('Vendor', vendorName ? new RegExp(vendorName) : /./);
    await p.fill('input[placeholder="Search products by name or SKU..."]', 'Preform'); await p.waitForTimeout(500);
    await p.locator('main button').filter({ hasText: /PET Preform/ }).first().click(); await p.waitForTimeout(300);
    const qty = p.locator('main table input[type="number"]').first();
    await qty.fill('500');
    const r = await save(null, 'purchase-orders');
    ok(r.status === 201, `purchase order saved (HTTP ${r.status} ${r.message || ''})`);
    const po = r.data;
    ok(po && po.items?.[0]?.quantity === 500 && po.grandTotal > 0, `PO ${po?.poNumber}: 500 preforms, total ${po?.grandTotal}`);
    // Confirm from the list's row menu, then the Receive page
    await open('/purchase-orders');
    const row = p.locator('main tr').filter({ hasText: po.poNumber }).first();
    await row.locator('button[aria-label="Open actions menu"]').click(); await p.waitForTimeout(300);
    await p.locator('[role="menu"]').last().locator('text=/^Confirm$/').first().click(); await p.waitForTimeout(1000);
    ok((await api('GET', `/purchase-orders/${po._id}`)).status === 'confirmed', 'confirmed from the row menu');
    await open(`/purchase-orders/${po._id}/receive`);
    await pick('Receive at Warehouse', /./);
    const rq = p.locator('main table input[type="number"]').first();
    await rq.fill('500');
    const rr = await save(null, 'purchase-orders');
    ok(rr.status === 200, `received on the Receive page (HTTP ${rr.status} ${rr.message || ''})`);
    const after = (await api('GET', `/products/${preform._id}`)).quantity;
    ok(after === before + 500, `preform stock ${before} -> ${after}`);
  });

  await step('Production', async () => {
    const fg0 = (await api('GET', `/products/${case1l._id}`)).quantity;
    const rm0 = (await api('GET', `/products/${preform._id}`)).quantity;
    await open('/production/new');
    await pick('Product / Bottle Size', /1 Litre \(Case/);
    await fill('Planned Quantity', '20'); await fill('Total Produced', '20'); await fill('Rejected Quantity', '1');
    await p.locator('main button').filter({ hasText: /Add Material/ }).click(); await p.waitForTimeout(300);
    const matSel = p.locator('main select').filter({ has: p.locator('option', { hasText: /PET Preform/ }) }).last();
    const val = await matSel.locator('option').filter({ hasText: /PET Preform/ }).first().getAttribute('value');
    await matSel.selectOption(val);
    await p.locator('main input[placeholder="Quantity"]').last().fill('19');
    const r = await save(null, 'production');
    ok(r.status === 201, `production saved (HTTP ${r.status} ${r.message || ''})`);
    const fg1 = (await api('GET', `/products/${case1l._id}`)).quantity;
    const rm1 = (await api('GET', `/products/${preform._id}`)).quantity;
    ok(fg1 === fg0 + 19 && rm1 === rm0 - 19, `stock: cases ${fg0} -> ${fg1} (+19 good), preforms ${rm0} -> ${rm1} (-19)`);
  });

  await step('Delivery challans', async () => {
    await open('/delivery-challans/new');
    const sel = p.locator('main select').filter({ has: p.locator('option', { hasText: 'Meenakshi Agencies' }) }).first();
    await sel.selectOption(await sel.locator('option', { hasText: 'Meenakshi Agencies' }).first().getAttribute('value'));
    await p.fill('input[placeholder="Search and add products..."]', '20 Litre'); await p.waitForTimeout(500);
    await p.locator('main').locator('text=/20 Litre Water Can/').first().click(); await p.waitForTimeout(300);
    const r = await save(null, 'delivery-challans');
    ok(r.status === 201, `challan saved (HTTP ${r.status} ${r.message || ''})`);
    ok(r.data && r.data.items?.length === 1 && r.data.consignee?.name, `challan ${r.data?.challanNumber}: 1 item to ${r.data?.consignee?.name}`);
  });

  await step('Expenses', async () => {
    await open('/expenses'); await clickAdd(/Add Expense/);
    await pick('Category', /Electric/); await fill('Description', 'Power bill ' + stamp); await fill('Amount', '1500'); await fill('Vendor/Payee', 'TNEB');
    const r = await save(null, 'expenses');
    ok(r.status === 201, `expense saved (HTTP ${r.status} ${r.message || ''})`);
    const e = rows(await api('GET', '/expenses')).find((x) => x.description === 'Power bill ' + stamp);
    ok(e && near(e.amount, 1500), `amount stored: ${e?.amount}`);
  });

  await step('Investments', async () => {
    await open('/investments'); await clickAdd(/Add Investment/);
    await fill('Amount', '25000'); await fill('Investor Name', 'Owner ' + stamp);
    const r = await save(null, 'investments');
    ok(r.status === 201, `investment saved (HTTP ${r.status} ${r.message || ''})`);
  });

  await step('Salary payments', async () => {
    await open('/salaries'); await clickAdd(/Add Payment/);
    await fill('Employee Name', 'Kumar ' + stamp); await fill('Salary Month', '2026-12'); await fill('Amount', '12000');
    const r = await save(null, 'salaries');
    ok(r.status === 201, `salary saved (HTTP ${r.status} ${r.message || ''})`);
  });

  await step('Payments', async () => {
    const inv = (await api('POST', '/invoices', { customerId: rows(await api('GET', '/customers?limit=200')).find((c) => c.name === 'Meenakshi Agencies')._id, items: [{ product: can._id, quantity: 1, rate: 100 }], status: 'sent' }));
    await open('/payments'); await clickAdd(/Record Payment/);
    const dlg = scope();
    await dlg.locator('input[placeholder="Search by invoice number or customer..."]').fill(inv.invoiceNumber.slice(-7)); await p.waitForTimeout(800);
    const hit = dlg.locator('text=' + inv.invoiceNumber).first();
    if (!(await hit.count())) throw new Error('invoice not offered in Record Payment');
    await hit.click(); await p.waitForTimeout(300);
    await fill('Amount', '50');
    const r = await save(/Record Payment/, 'payments');
    ok(r.status === 201, `payment saved (HTTP ${r.status} ${r.message || ''})`);
    const pays = await api('GET', `/payments/invoice/${inv._id}`);
    const list = Array.isArray(pays) ? pays : pays?.payments || [];
    ok(list.some((x) => Number(x.amount) === 50), `payment of 50 linked to ${inv.invoiceNumber}`);
  });

  await step('Receipts', async () => {
    await open('/receipts'); await clickAdd(/Add|New/);
    await fill('Customer Name', 'Anbu Traders ' + stamp); await fill('Amount', '750');
    const r = await save(null, 'payments');
    ok(r.status === 201 || r.status === 200, `receipt saved (HTTP ${r.status} ${r.message || ''})`);
  });

  await step('Users', async () => {
    await open('/users'); await clickAdd(/Add User/);
    await fill('Full Name', 'Priya ' + stamp); await fill('Email Address', `priya${stamp}@click.test`);
    const pw = scope().locator('input[type="password"]').first();
    if (await pw.count()) await pw.fill('Test@12345');
    await pick('Role', /Staff/i);
    const r = await save(null, 'users');
    ok(r.status === 201, `user saved (HTTP ${r.status} ${r.message || ''})`);
    const lg = await (await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `priya${stamp}@click.test`, password: 'Test@12345' }) })).json();
    ok(!!lg.token && lg.user?.role === 'staff', 'the new user signs in as staff');
  });

  await step('Settings - profile', async () => {
    await open('/settings');
    await fill('Phone Number', '9000012345');
    const r = await save(/Save Changes/, 'auth/updatedetails');
    ok(r.status === 200, `profile saved (HTTP ${r.status} ${r.message || ''})`);
    await open('/settings');
    ok((await (await field('Phone Number')).inputValue()) === '9000012345', 'phone still there after reload');
  });

  await step('Settings - company', async () => {
    await open('/settings');
    await p.locator('main button').filter({ hasText: /^Company$/ }).first().click(); await p.waitForTimeout(500);
    await fill('City', 'Kovilpatti');
    const r = await save(/Save/, 'tenant');
    ok(r.status === 200, `company saved (HTTP ${r.status} ${r.message || ''})`);
  });

  console.log('  page errors:', errs.length ? errs : 'none');
  if (errs.length) process.exitCode = 1;
  await browser.close();
})().catch((e) => { console.error('FAILED', e.stack.split('\n').slice(0, 3).join(' | ')); process.exit(1); });
