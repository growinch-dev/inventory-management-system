// POS / Quick Sale - full test in the browser + checks of what was saved.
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
const ok = (c, m) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1; };
const money = (t) => Number(String(t).replace(/[^0-9.]/g, ''));
const r2 = (n) => Math.round(n * 100) / 100;

(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  const ad = (await call('POST', '/auth/login', null, { email: 'owner@click.test', password: 'Test@12345' })).j.token;
  // test products: 18% GST, 0% GST, low stock, and a raw material (should not be sold at POS)
  const mk = async (b) => (await call('POST', '/products', ad, { unitPrice: 100, quantity: 50, ...b })).j.data;
  const pA = await mk({ name: 'POS Bottle 1L', sku: 'POS-A', unitPrice: 20, taxRate: 18, quantity: 100, barcode: '8901234567890' });
  const pB = await mk({ name: 'POS Can 20L', sku: 'POS-B', unitPrice: 50, taxRate: 0, quantity: 40 });
  const pC = await mk({ name: 'POS Rare Item', sku: 'POS-C', unitPrice: 10, taxRate: 5, quantity: 2 });
  await mk({ name: 'POS Raw Preform', sku: 'POS-RAW', unitPrice: 1, productType: 'raw_material', quantity: 1000 });
  const cust = (await call('POST', '/customers', ad, { name: 'Murugan Stores', phone: '9876500001', email: 'murugan@test.in' })).j.data;
  ok(pA && pB && pC && cust, 'test products (18% GST, 0% GST, low stock, raw material) and a customer created');
  const stock = async (id) => (await call('GET', `/products/${id}`, ad)).j.data.quantity;

  const browser = await chromium.launch({ executablePath: require('../lib/env').CHROME });
  const p = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const apiErrs = []; p.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400) apiErrs.push(`${r.status()} ${r.request().method()} ${r.url().replace(B, '')}`); });
  await p.goto(B + '/login', { waitUntil: 'networkidle' });
  await p.fill('#email', 'owner@click.test'); await p.fill('#password', 'Test@12345'); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login')); await p.waitForLoadState('networkidle');
  await p.goto(B + '/pos', { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
  ok(new URL(p.url()).pathname === '/pos', 'POS page opens');

  const search = p.locator('input[placeholder="Search products by name or SKU..."]');
  const add = async (text, name) => {
    await search.click(); await search.fill(''); await p.keyboard.type(text);
    await p.locator(`text=${name}`).first().click();
    await p.waitForTimeout(250);
  };
  // raw materials are not for sale
  await search.click(); await p.keyboard.type('POS');
  await p.waitForTimeout(300);
  const listed = await p.locator('p.font-medium.text-secondary').allTextContents();
  ok(!listed.includes('POS Raw Preform'), 'raw materials are not offered at POS (listed: ' + listed.filter((x) => x.startsWith('POS')).join(', ') + ')');
  await search.fill('');

  console.log('== Sale 1: walk-in, cash, 18% + 0% GST items');
  await add('POS-A', 'POS Bottle 1L');
  await add('POS Can', 'POS Can 20L');
  await p.locator('button[aria-label="Increase quantity"]').first().click(); // A -> 2
  const qtyB = p.locator('input[aria-label="Quantity"]').nth(1);
  await qtyB.fill('3'); await qtyB.press('Tab');
  await p.waitForTimeout(300);
  // expected: A 2x20 = 40 + 18% = 7.2 ; B 3x50 = 150 + 0% -> total 197.2
  const total1 = money(await p.locator('text=/^Pay ₹/').first().textContent());
  ok(total1 === 197.2, `screen total ₹${total1} (expected ₹197.2: 0% GST item must not be taxed)`);
  await p.click('text=/^Pay ₹/');
  await p.waitForSelector('text=Complete Sale');
  const recv = p.locator('input[type="number"]').last();
  await recv.fill('500');
  ok((await p.locator('text=/Change:/').textContent()).includes('302.80'), 'change shown for ₹500 received: ₹302.80');
  await p.screenshot({ path: path.join(shots, 'pos-payment.png') });
  await p.click('button:has-text("Complete Sale")');
  await p.waitForSelector('text=Sale completed', { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(800);
  ok((await p.locator('text=Cart is empty').count()) === 1, 'sale completed, cart cleared');
  let invs = (await call('GET', '/invoices?limit=50', ad)).j.data.filter((i) => i.notes === 'POS Sale');
  const inv1 = invs[0];
  ok(inv1 && inv1.status === 'paid' && inv1.paymentMethod === 'cash', `invoice ${inv1?.invoiceNumber} saved as paid (cash)`);
  ok(inv1 && r2(inv1.grandTotal) === 197.2, `invoice total ₹${inv1?.grandTotal} matches the screen`);
  ok(inv1 && inv1.items.find((i) => i.sku === 'POS-B')?.taxRate === 0, '0% GST item saved with 0% GST');
  ok((await stock(pA._id)) === 98 && (await stock(pB._id)) === 37, `stock deducted ONCE: A ${await stock(pA._id)} (100-2), B ${await stock(pB._id)} (40-3)`);
  const mv = (await call('GET', `/products/${pA._id}/movements`, ad)).j.data || [];
  ok(mv.filter((m) => m.type === 'out').length === 1, `one stock movement for the sale (found ${mv.filter((m) => m.type === 'out').length})`);

  console.log('== Sale 2: saved customer, UPI, 10% discount, barcode');
  await p.locator('input[placeholder^="Scan or enter barcode"]').fill('8901234567890');
  await p.locator('input[placeholder^="Scan or enter barcode"]').press('Enter');
  await p.waitForTimeout(400);
  ok((await p.locator('input[aria-label="Quantity"]').count()) === 1, 'barcode scan adds the product');
  await p.locator('button:has-text("Select")').first().click();
  if (await p.locator('input[placeholder="Search by name or phone..."]').count()) {
    await p.fill('input[placeholder="Search by name or phone..."]', 'Murugan');
    await p.locator('text=Murugan Stores').first().click();
  }
  ok((await p.locator('text=Murugan Stores').count()) >= 1, 'saved customer selected');
  await p.selectOption('select[aria-label="Discount type"]', 'percentage');
  await p.locator('input[placeholder="0"]').first().fill('10');
  await p.waitForTimeout(300);
  const total2 = money(await p.locator('text=/^Pay ₹/').first().textContent());
  ok(total2 === 21.24, `screen total ₹${total2} (₹20 - 10% = ₹18, + 18% GST on ₹18 = ₹21.24)`);
  await p.click('button:has-text("UPI")');
  await p.waitForSelector('text=Complete Sale');
  await p.locator('input[placeholder="Enter transaction reference..."]').fill('UPI-123456');
  await p.click('button:has-text("Complete Sale")');
  await p.waitForTimeout(1500);
  invs = (await call('GET', '/invoices?limit=50', ad)).j.data.filter((i) => i.notes === 'POS Sale');
  const inv2 = invs.find((i) => i.customer?.name === 'Murugan Stores');
  ok(inv2 && inv2.paymentMethod === 'upi' && inv2.paymentReference === 'UPI-123456' && inv2.status === 'paid', 'UPI sale saved for Murugan Stores with reference');
  ok(inv2 && r2(inv2.grandTotal) === total2, `invoice total ₹${inv2?.grandTotal} matches the screen ₹${total2}`);
  const pays = (await call('GET', '/payments?limit=50', ad)).j.data || [];
  ok(pays.some((x) => x.referenceNumber === inv1?.invoiceNumber && x.amount === 197.2 && x.paymentMethod === 'cash') && pays.some((x) => x.referenceNumber === inv2?.invoiceNumber && x.paymentMethod === 'upi'), 'both sales appear in Payments (received)');

  console.log('== Cash received less than the total');
  await add('POS-A', 'POS Bottle 1L');
  await p.click('button:has-text("Cash")'); await p.waitForSelector('text=Complete Sale');
  await p.locator('input[type="number"]').last().fill('5');
  ok(await p.locator('button:has-text("Complete Sale")').isDisabled(), 'Complete Sale is blocked when cash received is less than the total');
  await p.locator('input[type="number"]').last().fill('100');
  await p.click('button:has-text("Complete Sale")'); await p.waitForTimeout(1200);
  ok((await stock(pA._id)) === 96, `stock after 3rd sale: ${await stock(pA._id)} (98 - 1 barcode sale - 1)`);

  console.log('== Two counters sell the last item at the same moment');
  const pD = await mk({ name: 'POS Last One', sku: 'POS-D', unitPrice: 30, taxRate: 12, quantity: 1 });
  const sale = () => call('POST', '/invoices/pos-sale', ad, { items: [{ product: pD._id, quantity: 1 }], customer: { name: 'Walk-in Customer' }, paymentMethod: 'cash' });
  const both = await Promise.all([sale(), sale()]);
  ok(both.filter((x) => x.s === 201).length === 1 && both.filter((x) => x.s === 400).length === 1 && (await stock(pD._id)) === 0, `exactly one sale wins, the other is refused; stock ${await stock(pD._id)} (never negative)`);
  ok((await call('POST', '/invoices/pos-sale', ad, { items: [{ product: (await call('GET', '/products?productType=raw_material', ad)).j.data[0]._id, quantity: 1 }], paymentMethod: 'cash' })).s === 400, 'server refuses selling a raw material');
  ok((await call('POST', '/invoices/pos-sale', ad, { items: [], paymentMethod: 'cash' })).s === 400, 'server refuses an empty cart');

  console.log('== Stock limits');
  await add('POS-C', 'POS Rare Item');
  await p.locator('button[aria-label="Increase quantity"]').first().click();
  await p.locator('button[aria-label="Increase quantity"]').first().click(); // 3rd > stock 2
  await p.waitForTimeout(300);
  const q = await p.locator('input[aria-label="Quantity"]').first().inputValue();
  ok(q === '2', `cannot sell more than the stock (2): quantity box shows ${q}`);
  await p.click('button[aria-label^="Remove"]');
  ok((await p.locator('text=Cart is empty').count()) === 1, 'item removed from cart');

  // somebody else sold the stock meanwhile -> clear message, no half-made invoice
  await add('POS-C', 'POS Rare Item');
  await p.locator('button[aria-label="Increase quantity"]').first().click(); // 2
  await call('POST', `/products/${pC._id}/stock`, ad, { quantity: 1, type: 'out', reason: 'adjustment' });
  const before = (await call('GET', '/invoices?limit=100', ad)).j.data.length;
  await p.click('text=/^Pay ₹/'); await p.waitForSelector('text=Complete Sale');
  await p.click('button:has-text("Complete Sale")');
  await p.waitForTimeout(1500);
  const after = (await call('GET', '/invoices?limit=100', ad)).j.data.length;
  ok(after === before, `not enough stock -> no invoice left behind (invoices ${before} -> ${after})`);
  ok((await p.locator('text=/Insufficient stock|Only 1|not enough/i').count()) >= 1, 'clear "not enough stock" message shown');
  await p.screenshot({ path: path.join(shots, 'pos-stock.png') });

  console.log('  API errors seen by the page:', apiErrs.length ? apiErrs : 'none');
  console.log('  page errors:', errs.length ? errs : 'none');
  await browser.close();
})().catch((e) => { console.error('FAILED', e.stack.split('\n').slice(0, 3).join(' | ')); process.exit(1); });
