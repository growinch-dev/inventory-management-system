// Purchase orders, invoices, challans, POS and production: the bugs of the third QA report of 28 December 2026 stay fixed.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const { B, OUT, CHROME } = require('../lib/env');
const shots = path.join(OUT, 'shots');
fs.mkdirSync(shots, { recursive: true });
const call = async (method, url, token, body) => {
  const r = await fetch(B + '/api' + url, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) }, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => ({})) };
};
const ok = (c, m) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1; };
const PW = 'Test@12345';
const day = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

(async () => {
  const sa = (await call('POST', '/auth/login', null, { email: 'owner@growinch.test', password: 'Super@12345' })).j.token;
  const org = async (slug, countryCode) => {
    await call('POST', '/admin/tenants', sa, { companyName: 'QA ' + slug, slug, adminName: 'QA Admin', adminEmail: `admin@${slug}.test`, adminPassword: PW, countryCode, userLimit: 5 });
    const o = (await call('GET', '/admin/tenants', sa)).j.data.find((x) => x.slug === slug);
    await call('PUT', `/admin/tenants/${o.id}/modules`, sa, { warehouses: true });
    return (await call('POST', '/auth/login', null, { email: `admin@${slug}.test`, password: PW })).j.token;
  };
  const t = await org('sales-ae', 'AE');
  const post = (url, body) => call('POST', url, t, body);
  const patch = (url, body = {}) => call('PATCH', url, t, body);
  const get = async (url) => (await call('GET', url, t)).j.data;
  const warehouse = async (code) => (await post('/warehouses', { code, name: 'Warehouse ' + code, type: 'distribution', address: { city: 'Dubai', state: 'Dubai' } })).j.data;
  const A = await warehouse('A'); const Bw = await warehouse('B');
  const product = async (name, quantity, unitPrice = 10, home = Bw) => (await post('/products', { name, unitPrice, costPrice: unitPrice, taxRate: 5, quantity, warehouseRef: home._id })).j.data;
  const total = async (p) => (await get(`/products/${p._id}`)).quantity;
  const at = async (w, p) => (await get(`/transfers/products?warehouse=${w._id}`)).find((x) => x._id === p._id)?.available || 0;
  const places = async (p) => `${await at(A, p)}/${await at(Bw, p)}`;
  const vendor = (await post('/customers', { name: 'QA Vendor', phone: '0501234567', isVendor: true })).j.data;
  const customer = (await post('/customers', { name: 'QA Customer', phone: '0507654321' })).j.data;
  const order = (items, extra) => post('/purchase-orders', { customer: vendor._id, deliveryWarehouse: A._id, items: items.map(([p, quantity, rate]) => ({ product: p._id, quantity, rate, taxRate: 5 })), ...extra });

  console.log('== Purchase orders: receiving');
  const mat = await product('QA Ops Material', 7);
  let po = (await order([[mat, 5, 10]])).j.data;
  await patch(`/purchase-orders/${po._id}/confirm`);
  const receive = (quantity, p = mat, id = po._id) => patch(`/purchase-orders/${id}/receive`, { warehouseId: A._id, receivedItems: [{ product: p._id, quantity }] });
  let r = await receive(3);
  ok(r.j.data?.status === 'partial' && await places(mat) === '3/7' && await total(mat) === 10, `3 received at warehouse A are in A, B keeps its 7 (${await places(mat)})`);
  const move = (await get(`/products/${mat._id}/movements`)).find((m) => m.reason === 'purchase');
  ok(move.warehouse === 'Warehouse A' && move.newQuantity === 10, 'the stock movement names warehouse A');
  ok((await receive(3)).s === 400 && (await receive(-1)).s === 400 && (await receive(0)).s === 400 && await total(mat) === 10, 'more than ordered, negative and nothing are refused');
  let both = await Promise.all([receive(2), receive(2)]);
  ok(both.filter((x) => x.s === 200).length === 1 && await total(mat) === 12 && (await get(`/purchase-orders/${po._id}`)).status === 'received', `two clicks on Receive count once (${await places(mat)})`);
  const gone = await product('Sold out', 0);
  po = (await order([[mat, 1, 10], [gone, 4, 10]])).j.data; await patch(`/purchase-orders/${po._id}/confirm`);
  r = await patch(`/purchase-orders/${po._id}/receive`, { warehouseId: A._id, receivedItems: [{ product: gone._id, quantity: 4 }, { product: mat._id, quantity: 9 }] });
  ok(r.s === 400 && await total(gone) === 0 && await total(mat) === 12, 'one wrong line: nothing at all is received');

  console.log('== Purchase orders: totals and checks');
  po = (await order([[mat, 5, 10]], { discountType: 'percentage', discountValue: 10 })).j.data;
  ok(po.totalTax === 2.25 && po.grandTotal === 47.25, `50 with 10% off: VAT ${po.totalTax}, total ${po.grandTotal}`);
  ok((await order([[mat, 1, 10]], { discountValue: 150 })).s === 400 && (await order([[mat, 1, 10]], { discountType: 'fixed', discountValue: 11 })).s === 400 && (await order([[mat, 1, 10]], { discountValue: -5 })).s === 400, 'discount over 100%, over the subtotal and below 0 are refused');
  ok((await order([[mat, 1, 10]], { expectedDeliveryDate: '2020-01-01' })).s === 400 && (await order([[mat, 1, 10]], { expectedDeliveryDate: day(3) })).s === 201, 'delivery in 2020 refused, in 3 days accepted');
  ok((await order([[mat, 2.5, 10]])).s === 400, '2.5 pieces are refused, not cut to 2');
  r = await call('PUT', `/purchase-orders/${po._id}`, t, { items: [{ product: mat._id, quantity: 10, rate: 10, taxRate: 5 }], status: 'received', grandTotal: 1 });
  ok(r.j.data?.grandTotal === 94.5 && r.j.data.status === 'draft', `editing recalculates (${r.j.data?.grandTotal}); totals and status cannot be sent`);

  console.log('== Invoices');
  const tea = await product('Tea', 20, 26.375); const cup = await product('Cup', 20, 10);
  const invoice = async (items, extra) => (await post('/invoices', { customerId: customer._id, items: items.map(([p, quantity]) => ({ product: p._id, quantity })), status: 'confirmed', ...extra })).j.data;
  let inv = await invoice([[tea, 2]], { status: 'draft' });
  ok(inv.grandTotal === 55.39 && inv.totalTax === 2.64 && /Thirty Nine Fils/.test(inv.amountInWords), `amounts have 2 decimals: ${inv.subtotal} + ${inv.totalTax} = ${inv.grandTotal}, ${inv.amountInWords}`);
  ok((await post('/invoices', { customerId: customer._id, items: [{ product: tea._id, quantity: 2.5 }] })).s === 400, '2.5 pieces are refused');
  ok((await post('/invoices', { customerId: customer._id, items: [{ product: cup._id, quantity: 1 }], invoiceDate: new Date(), dueDate: day() })).s === 201, 'due on the day of the invoice is accepted');
  inv = await invoice([[cup, 4], [tea, 15]]);
  const other = await invoice([[tea, 10]]); await patch(`/invoices/${other._id}/dispatch`);
  r = await patch(`/invoices/${inv._id}/dispatch`);
  ok(r.s === 400 && /Tea/.test(r.j.message) && await total(cup) === 20 && await total(tea) === 10, `one item short: nothing is dispatched (${r.j.message})`);
  inv = await invoice([[cup, 4]]);
  both = await Promise.all([1, 2, 3].map(() => patch(`/invoices/${inv._id}/dispatch`)));
  ok(both.filter((x) => x.s === 200).length === 1 && await total(cup) === 16, `three clicks on Dispatch take the stock once (${await total(cup)})`);
  const copy = (await post(`/invoices/${inv._id}/duplicate`)).j.data;
  ok(copy.status === 'draft' && !copy.stockDeducted, 'a copy of a dispatched invoice starts as a normal draft');
  await patch(`/invoices/${copy._id}/cancel`); ok(await total(cup) === 16, 'cancelling the draft copy adds no stock');
  both = await Promise.all([1, 2].map(() => patch(`/invoices/${inv._id}/cancel`)));
  ok(both.filter((x) => x.s === 200).length === 1 && await total(cup) === 20 && (await get(`/invoices/${inv._id}`)).status === 'cancelled', `cancelling a dispatched invoice puts the stock back once (${await total(cup)})`);
  ok((await patch(`/invoices/${inv._id}/status`, { status: 'paid' })).s === 400, 'a cancelled invoice cannot be paid');
  inv = await invoice([[cup, 2]]);
  await post('/payments', { referenceType: 'invoice', referenceId: inv._id, amount: 10, paymentMethod: 'cash' });
  ok((await patch(`/invoices/${inv._id}/cancel`)).s === 400, 'an invoice with a payment cannot be cancelled');
  r = await patch(`/invoices/${inv._id}/status`, { status: 'paid', paymentMethod: 'cheque', paymentReference: 'CH-7' });
  const pays = (await get(`/payments/invoice/${inv._id}`)).payments;
  ok(r.j.data?.status === 'paid' && pays.length === 2 && pays.some((x) => x.amount === 11 && x.paymentMethod === 'cheque') && await total(cup) === 18, 'Mark as Paid records the remaining 11 by cheque and takes the stock');
  ok((await patch(`/invoices/${inv._id}/cancel`)).s === 400 && (await patch(`/invoices/${inv._id}/status`, { status: 'draft' })).s === 400, 'a paid invoice stays paid');
  inv = await invoice([[cup, 1]]);
  await post('/payments', { referenceType: 'invoice', referenceId: inv._id, amount: 10.5, paymentMethod: 'bank_transfer' });
  ok((await get(`/invoices/${inv._id}`)).status === 'paid' && await total(cup) === 17, 'paid in full on the Payments page: the stock leaves too');
  const drafts = []; for (let i = 0; i < 3; i++) drafts.push(await invoice([[cup, 1]], { status: 'draft' }));
  await call('DELETE', `/invoices/${drafts[1]._id}`, t);
  const next = await post('/invoices', { customerId: customer._id, items: [{ product: cup._id, quantity: 1 }] });
  ok(next.s === 201, `a new invoice can be made after deleting one (HTTP ${next.s} ${next.j.message || next.j.data?.invoiceNumber})`);

  console.log('== Selling after receiving in two warehouses');
  const two = await product('Two places', 3);
  po = (await order([[two, 4, 10]])).j.data; await patch(`/purchase-orders/${po._id}/confirm`); await receive(4, two, po._id);
  await post('/invoices/pos-sale', { items: [{ product: two._id, quantity: 5 }], paymentMethod: 'cash' });
  ok(await places(two) === '2/0', `7 in two places, 5 sold: ${await places(two)}`);
  await post('/production', { product: two._id, plannedQuantity: 6, producedQuantity: 6, rejectedQuantity: 0 });
  ok(await places(two) === '2/6', `6 produced go to its own warehouse only: ${await places(two)}`);

  console.log('== Delivery challans');
  const drum = await product('Drum', 10, 33.333);
  const challan = (extra) => ({ challanType: 'returnable', challanDate: day(), consignee: { name: 'QA Customer' }, items: [{ product: drum._id, quantity: 3, rate: 33.5 }], ...extra });
  let dc = (await post('/delivery-challans', challan({ expectedReturnDate: day(5) }))).j.data;
  r = await call('PUT', `/delivery-challans/${dc._id}`, t, challan({ expectedReturnDate: day(5), status: 'returned' }));
  ok(r.j.data?.items[0].productName === 'Drum' && r.j.data.items[0].sku === drum.sku && r.j.data.totalValue === 100.5 && r.j.data.status === 'draft', `saving again keeps name, SKU and amount (${r.j.data?.items[0].productName}, ${r.j.data?.totalValue})`);
  ok((await post('/delivery-challans', challan({ expectedReturnDate: day(-1) }))).s === 400, 'a return date before the challan date is refused');
  const late = (await post('/delivery-challans', challan({ challanDate: day(-9), expectedReturnDate: day(-5) }))).j.data;
  const overdue = async () => (await get('/delivery-challans/stats')).overdueReturns?.[0]?.count || 0;
  ok(await overdue() === 0 && !(await get(`/delivery-challans/${late._id}`)).isOverdue, 'a draft is never an overdue return');
  await patch(`/delivery-challans/${late._id}/dispatch`);
  ok(await overdue() === 1 && (await get(`/delivery-challans/${late._id}`)).isOverdue, 'once dispatched, it is');
  await patch(`/delivery-challans/${dc._id}/dispatch`);
  const back = (list) => patch(`/delivery-challans/${dc._id}/return`, { returnedItems: list.map(([quantityReturned, condition]) => ({ product: drum._id, quantityReturned, condition })) });
  ok((await back([[1, 'good'], [3, 'damaged']])).s === 400 && await total(drum) === 4, 'returning too much: nothing is returned');
  await back([[1, 'good'], [1, 'damaged']]); ok(await total(drum) === 5, 'good items come back into stock, damaged ones do not');
  r = await patch(`/delivery-challans/${dc._id}/convert-to-invoice`);
  const billed = r.j.data?.invoice;
  ok(billed?.items[0].quantity === 2 && billed.grandTotal === 70.35 && billed.taxBreakdown.igst.amount === 3.35, `the invoice has the 2 that did not come back in order, one VAT line: ${billed?.grandTotal}`);
  await patch(`/invoices/${billed._id}/cancel`); dc = await get(`/delivery-challans/${dc._id}`);
  ok(await total(drum) === 5 && dc.status === 'partial_return' && !dc.convertedToInvoice, 'cancelling that invoice opens the challan again');

  console.log('== Production');
  const make = (productionDate) => post('/production', { product: cup._id, plannedQuantity: 5, producedQuantity: 5, rejectedQuantity: 0, productionDate });
  const cups = await total(cup);
  ok((await make('2030-01-01')).s === 400 && await total(cup) === cups && (await make(day())).s === 201, 'an entry for 2030 is refused, for today accepted');

  const browser = await chromium.launch({ executablePath: CHROME });
  const errs = [];
  const open = async (slug) => {
    const p = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(B + '/login', { waitUntil: 'networkidle' });
    await p.fill('#email', `admin@${slug}.test`); await p.fill('#password', PW); await p.keyboard.press('Enter');
    await p.waitForURL((u) => !u.pathname.startsWith('/login')); await p.waitForLoadState('networkidle');
    p.open = async (url) => { await p.goto(`${B}/${slug}${url}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(400); };
    p.text = () => p.locator('main').innerText();
    return p;
  };
  const p = await open('sales-ae');
  const shot = (name) => p.screenshot({ path: path.join(shots, `sp-${name}.png`) });
  const dlg = p.locator('[role="dialog"]');

  console.log('== Purchase orders in the browser');
  await p.open('/purchase-orders/new');
  const names = await p.locator('main select').first().locator('option').allInnerTexts();
  ok(names.includes('QA Vendor') && !names.includes('QA Customer'), 'the vendor list has vendors only: ' + names.join(', '));
  await p.locator('main select').first().selectOption({ label: 'QA Vendor' });
  await p.fill('input[placeholder="Search products by name or SKU..."]', 'QA Ops'); await p.waitForTimeout(400);
  await p.locator('main button:has-text("QA Ops Material")').click();
  const qty = p.getByLabel('Quantity of QA Ops Material'); const disc = p.getByLabel('Discount', { exact: true });
  await qty.fill('5'); await disc.fill('150');
  let text = await p.text(); ok(/more than 100%/.test(text) && !/AED -\d/.test(text), '150% off shows an error and no negative total'); await shot('po-discount');
  await disc.fill('10'); text = await p.text(); ok(text.includes('AED 2.25') && text.includes('AED 47.25'), 'the form shows VAT 2.25 and total 47.25');
  await qty.fill('2.5'); const count = async () => (await call('GET', '/purchase-orders', t)).j.total; const before = await count();
  await p.locator('main button[type="submit"]').last().click(); await p.waitForTimeout(500);
  ok(await qty.inputValue() === '2.5' && await count() === before, '2.5 stays in the box and is not saved'); await qty.fill('5');
  await p.locator('main button[type="submit"]').last().click(); await p.waitForTimeout(1000); ok(await count() === before + 1, 'then it is saved');
  const received = (await get('/purchase-orders?status=received'))[0];
  await p.open(`/purchase-orders/${received._id}`); text = await p.text();
  ok(await p.locator('main input, main select').count() === 0 && text.includes(received.poNumber) && !/Update/.test(text), 'View shows the order without a form'); await shot('po-view');
  await p.open(`/purchase-orders/${received._id}/edit`); await p.waitForTimeout(400); ok(!p.url().endsWith('/edit'), 'the edit page of a received order leads back to the view');

  console.log('== Invoices in the browser');
  inv = await invoice([[cup, 2]]); await p.open(`/invoices/${inv._id}`);
  const stock = await total(cup);
  await p.click('main button:has-text("Dispatch")'); await p.waitForTimeout(300); await shot('invoice-dispatch');
  ok(await dlg.count() === 1 && await total(cup) === stock, 'Dispatch asks first');
  await dlg.locator('button:has-text("Dispatch")').click(); await p.waitForTimeout(900); ok(await total(cup) === stock - 2, 'then the stock leaves');
  await p.click('main button:has-text("Mark as Paid")'); await p.waitForTimeout(300); await shot('invoice-pay');
  const methods = await p.locator('#payment-method option').allInnerTexts();
  ok(methods.includes('Cash') && !methods.includes('UPI') && (await dlg.innerText()).includes('AED 21.00'), 'Mark as Paid asks for the method, without UPI in the UAE: ' + methods.join(', '));
  await p.selectOption('#payment-method', 'bank_transfer'); await dlg.locator('button:has-text("Mark as Paid")').click(); await p.waitForTimeout(900);
  const paid = await get(`/invoices/${inv._id}`); ok(paid.status === 'paid' && paid.paymentMethod === 'bank_transfer', 'paid by bank transfer');
  await p.open(`/invoices/${inv._id}/edit`); await p.waitForTimeout(400); ok(!p.url().endsWith('/edit'), 'the edit page of a paid invoice leads back to the invoice');
  inv = await invoice([[cup, 1]]); await p.open(`/invoices/${inv._id}`);
  await p.click('main button:has-text("Cancel Invoice")'); await dlg.locator('button:has-text("Cancel Invoice")').click(); await p.waitForTimeout(900);
  ok((await get(`/invoices/${inv._id}`)).status === 'cancelled' && (await p.text()).includes('Cancelled'), 'Cancel Invoice works from the page');

  console.log('== Challans in the browser');
  dc = (await post('/delivery-challans', challan({ expectedReturnDate: day(5) }))).j.data;
  await p.open(`/delivery-challans/${dc._id}/edit`); text = await p.text();
  ok(!/E-Way|Pincode/.test(text) && text.includes('P.O. Box'), 'no E-Way Bill and Pincode in the UAE');
  await p.locator('main button[type="submit"]').click(); await p.waitForTimeout(1000);
  await p.open(`/delivery-challans/${dc._id}`); text = await p.text(); await shot('challan');
  ok(text.includes('Drum') && text.includes(drum.sku) && text.includes('AED 100.50'), 'saved without changes: name, SKU and amount are still there');

  console.log('== POS');
  await p.open('/pos'); text = await p.text(); ok(!text.includes('UPI') && text.includes('Cash') && text.includes('Card'), 'no UPI in the UAE');
  const scan = p.locator('input[placeholder="Scan or enter barcode..."]');
  await scan.focus(); await p.keyboard.type('NOPE-123'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  ok(await p.locator('text=Product not found: NOPE-123').count() === 1, 'an unknown code gives one message');
  await scan.focus(); await p.keyboard.type(cup.sku); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  const posQty = p.getByLabel('Quantity', { exact: true }); ok(await posQty.inputValue() === '1', 'one scan adds one');
  const cost = p.getByLabel('Price of Cup'); await cost.fill('-5'); ok(await cost.inputValue() !== '-5' && !/AED -/.test(await p.text()), 'a negative price is refused at once');
  await cost.fill('10'); await posQty.fill('1.5'); await p.click('main button:has-text("Cash")'); await p.waitForTimeout(300); ok(await dlg.count() === 0, '1.5 pieces cannot be paid'); await posQty.fill('1');
  await p.locator('input[placeholder="Customer name"]').fill('Mr Before'); await p.locator('main input[type="number"]').last().fill('10');
  await p.setViewportSize({ width: 1280, height: 600 }); await shot('pos-short');
  ok(await p.locator('main span:has-text("Tax (VAT)")').evaluate((e) => { const b = e.getBoundingClientRect(); return b.top > 0 && document.elementFromPoint(b.left + 2, b.top + 2) === e; }).catch(() => false), 'VAT is visible on a short screen without scrolling the panel');
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.click('main button:has-text("Cash")'); await dlg.locator('button:has-text("Complete Sale")').click(); await p.waitForTimeout(1200);
  ok(await p.locator('input[placeholder="Customer name"]').inputValue() === 'Walk-in Customer', 'the next sale starts with "Walk-in Customer"');
  const sale = (await get('/invoices?limit=1'))[0]; await p.open(`/invoices/${sale._id}`); text = (await p.text()).replace(/\s+/g, ' ');
  ok(sale.customer.name === 'Mr Before' && /Subtotal AED 10\.00 Discount -AED 1\.00 VAT AED 0\.45 Grand Total AED 9\.45/.test(text), 'the invoice shows the discount: 10.00 - 1.00 + 0.45 = 9.45'); await shot('invoice-discount');
  await p.click('main button:has-text("Download PDF")'); await p.waitForTimeout(800); ok(errs.length === 0, 'PDF made without errors');
  await p.open('/pos'); await p.click('button[title="Scan Barcode"]'); await p.waitForTimeout(500); await shot('pos-scanner');
  ok(await p.locator('body').evaluate((b) => /camera|manual/i.test(b.innerText)), 'the camera button opens the scanner');

  console.log('== India keeps its own fields');
  await org('sales-in', 'IN'); const q = await open('sales-in');
  await q.open('/pos'); const pos = await q.text(); await q.open('/delivery-challans/new'); const form = await q.text();
  ok(pos.includes('UPI') && form.includes('E-Way Bill Number') && form.includes('Pincode'), 'UPI, E-Way Bill and Pincode are still there');

  console.log('== Screen widths');
  for (const width of [375, 812, 1050, 1558]) {
    await p.setViewportSize({ width, height: 800 });
    for (const url of ['/purchase-orders', `/purchase-orders/${received._id}`, `/invoices/${sale._id}`, '/invoices']) {
      await p.open(url);
      const cut = await p.evaluate(() => [...document.querySelectorAll('main p, main h1, main button')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && !e.closest('table') && (b.right > window.innerWidth + 1 || (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')); }).map((e) => e.innerText.slice(0, 30)));
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth) && !cut.length, `${width}px ${url.replace(/[0-9a-f]{24}/, ':id')}: fits ${cut.slice(0, 4).join(' | ')}`);
      if (url === '/purchase-orders') {
        await shot(`${width}-orders`);
        if (width >= 1050) ok(await p.evaluate(() => { const e = document.querySelector('main table').parentElement; return e.scrollWidth <= e.clientWidth + 1; }), `${width}px: the Actions column is completely visible`);
      }
    }
  }
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join(' | '));
  await Promise.race([browser.close(), new Promise((res) => setTimeout(res, 5000))]);
  process.exit(process.exitCode || 0); // some Chrome versions never report that they closed
})().catch((e) => { console.log('FAILED ' + e.stack); process.exit(1); });
