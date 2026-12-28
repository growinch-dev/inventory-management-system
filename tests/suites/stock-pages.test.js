// Stock Movements, Transfers, Labels & QR: the bugs of the QA report of 28 December 2026 stay fixed.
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
  await call('POST', '/admin/tenants', sa, { companyName: 'QA Demo', slug: 'qa-demo', adminName: 'QA Admin', adminEmail: 'admin@qa-demo.test', adminPassword: PW, countryCode: 'AE', userLimit: 5 });
  const org = (await call('GET', '/admin/tenants', sa)).j.data.find((t) => t.slug === 'qa-demo');
  await call('PUT', `/admin/tenants/${org.id}/modules`, sa, { warehouses: true, labels: true });
  const t = (await call('POST', '/auth/login', null, { email: 'admin@qa-demo.test', password: PW })).j.token;
  const XSS = '<img src=x onerror="window.opener&&(window.opener.__xss=1);window.__xss=1"> water';
  const make = async (name, sku, quantity) => (await call('POST', '/products', t, { name, sku, unitPrice: 25.5, quantity })).j.data;
  const bad = await make(XSS, 'QAT-XSS', 20);
  const box = await make('Box of bottles', 'QAT-BOX', 20);
  await call('POST', `/products/${box._id}/stock`, t, { type: 'out', quantity: 3, reason: 'damage' });

  const browser = await chromium.launch({ executablePath: CHROME });
  const errs = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true, timezoneId: 'Asia/Dubai' });
  await ctx.addInitScript(() => { window.print = () => {}; });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(B + '/login', { waitUntil: 'networkidle' });
  await p.fill('#email', 'admin@qa-demo.test'); await p.fill('#password', PW); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login')); await p.waitForLoadState('networkidle');
  const go = async (url) => { await p.goto(B + '/qa-demo' + url, { waitUntil: 'networkidle' }); await p.waitForTimeout(500); };
  const shot = (name) => p.screenshot({ path: path.join(shots, `stock-${name}.png`) });
  const fits = () => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  console.log('== Movements');
  const all = (await call('GET', '/movements?limit=100', t)).j.data;
  const outs = all.filter((m) => m.type === 'out').length;
  ok(all.length >= 3 && outs >= 1 && outs < all.length, `test data: ${all.length} movements, ${outs} out`);
  const day = new Date(all[0].createdAt).toISOString().slice(0, 10);
  ok((await call('GET', `/movements?startDate=${day}&endDate=${day}`, t)).j.pagination.total === all.filter((m) => m.createdAt.slice(0, 10) === day).length, 'API: one day includes that whole day');
  await go('/movements');
  const rows = () => p.locator('tbody tr').count();
  const settle = async () => { await p.waitForLoadState('networkidle'); await p.waitForTimeout(400); };
  const csvRows = async () => {
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('button:has-text("Export")')]);
    return fs.readFileSync(await d.path(), 'utf8').trim().split('\n').length - 1;
  };
  const type = p.getByLabel('Movement type');
  await type.selectOption('out'); await settle();
  ok(await rows() === outs, `Stock Out works at once, with More Filters closed (${await rows()} rows)`);
  ok(await csvRows() === outs, 'the export has the same lines as the table');
  await p.click('button:text-is("Clear")'); await settle();
  ok(await rows() === all.length && await type.inputValue() === '', 'Clear brings all movements back');
  await p.click('button:has-text("More Filters")');
  const local = await p.evaluate((x) => { const d = new Date(x); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, all[0].createdAt);
  await p.getByLabel('Start Date').fill(local); await p.getByLabel('End Date').fill(local); await settle();
  ok(await rows() === all.length, `one-day filter shows that day (${await rows()} rows)`);
  ok(await csvRows() === all.length, 'export of one day has the same lines');
  await p.getByLabel('Start Date').fill('2030-01-02'); await settle();
  ok((await p.locator('[role="alert"]').allInnerTexts()).some((x) => x.includes('start date must be')), 'start after end shows an error');
  ok(await p.locator('button:has-text("Export")').isDisabled(), 'no export with wrong dates');
  ok((await p.locator('main').innerText()).includes('Last 30 days, all movements'), 'the cards say which period they cover');

  console.log('== Transfers');
  await go('/transfers'); await p.locator('button:has-text("Transfer")').first().click();
  const dlg = p.locator('[role="dialog"]');
  ok((await dlg.innerText()).includes('at least two active warehouses') && await dlg.locator('button[type="submit"]').isDisabled(), 'without warehouses the form says why and cannot be sent');
  await p.keyboard.press('Escape'); ok(await dlg.count() === 0, 'Escape closes the form');
  const wh = [];
  for (const [code, name] of [['WA', 'Alpha store'], ['WB', 'Beta store']]) wh.push((await call('POST', '/warehouses', t, { code, name, type: 'distribution', address: { city: 'Dubai', state: 'Dubai' } })).j);
  ok(wh.every((x) => x.data), 'two warehouses created ' + wh.map((x) => x.data ? '' : x.message).join(' '));
  if (!wh.every((x) => x.data)) throw new Error('no warehouses');
  wh.forEach((x, i) => { wh[i] = x.data; });
  await go('/transfers'); await p.locator('button:has-text("Transfer")').first().click();
  for (const l of ['From Warehouse *', 'To Warehouse *', 'Priority', 'Reason', 'Expected Delivery', 'Notes', 'Product 1', 'Quantity 1', 'Close']) ok(await dlg.getByLabel(l, { exact: true }).count() === 1, `field "${l}" has a label`);
  ok((await dlg.innerText()).includes('source warehouse first'), 'says why Scan is off');
  await dlg.getByLabel('From Warehouse *').selectOption(wh[0]._id); await dlg.getByLabel('To Warehouse *').selectOption(wh[1]._id);
  await dlg.locator('button:text-is("Scan")').click(); await p.waitForTimeout(400);
  const scan = p.locator('h3:has-text("Scan Barcode")');
  ok(await scan.evaluate((e) => { const b = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(b.x + 5, b.y + 5)); }), 'the scanner opens on top of the form');
  await shot('scanner');
  await scan.locator('xpath=ancestor::div[contains(@class,"justify-between")][1]').locator('button').click(); await p.waitForTimeout(300);
  await dlg.getByLabel('Product 1').selectOption(box._id); await dlg.getByLabel('Quantity 1').fill('999');
  ok(/More than in stock:\s*17/.test(await dlg.innerText()), '999 of 17 shows a warning'); await shot('transfer-warning');
  await dlg.getByLabel('Quantity 1').fill('5'); await dlg.locator('button[type="submit"]').click(); await settle();
  const list = (await call('GET', '/transfers', t)).j.data;
  ok(list.length === 1 && list[0].items[0].quantity === 5, 'a product of the default place "Main" can be transferred');
  const over = await call('POST', '/transfers', t, { fromWarehouse: wh[0]._id, toWarehouse: wh[1]._id, items: [{ product: box._id, quantity: 10 }, { product: box._id, quantity: 10 }] });
  ok(over.s === 400 && /Insufficient/.test(over.j.message), 'server refuses two lines that are together above the stock: ' + over.j.message);
  ok((await call('POST', '/transfers', t, { fromWarehouse: wh[0]._id, toWarehouse: wh[1]._id, items: [{ product: box._id, quantity: -5 }] })).s === 400, 'server refuses a negative quantity');
  ok((await call('PUT', `/transfers/${list[0]._id}/ship`, t, {})).s === 200 && (await call('GET', `/products/${box._id}`, t)).j.data.quantity === 12, 'shipping takes the stock out');
  const rec = await call('PUT', `/transfers/${list[0]._id}/receive`, t, { receivedItems: [{ product: box._id, receivedQuantity: 5 }] });
  ok(rec.j.data?.status === 'completed' && (await call('GET', `/products/${box._id}`, t)).j.data.quantity === 17, 'receiving completes it and adds the stock');

  console.log('== Labels');
  await go('/labels?product=' + bad._id); await p.waitForTimeout(600);
  const printed = async () => {
    const [w] = await Promise.all([ctx.waitForEvent('page'), p.click('button:has-text("Print All Labels")')]);
    await w.waitForLoadState(); await w.waitForTimeout(700); return w;
  };
  let w = await printed();
  ok(await w.evaluate(() => !window.__xss) && await p.evaluate(() => !window.__xss) && (await w.locator('.name').first().textContent()) === XSS, 'a script in a product name is printed as text and does not run');
  ok((await w.locator('.price').first().innerText()) === 'AED 25.50', 'price on the print page: AED 25.50'); await w.close();
  const opts = async (l) => p.getByLabel(l).locator('option').allInnerTexts();
  ok(!(await opts('Label Size')).concat(await opts('Code Type')).some((x) => /select an option/i.test(x)), 'no empty choice for code type and size');
  await go('/labels?product=' + box._id); await p.waitForTimeout(600);
  await p.getByLabel('Number of labels').fill('30'); await p.waitForTimeout(1200);
  const shapes = {};
  for (const size of ['small', 'medium', 'large', 'a4_sheet']) {
    for (const code of ['qrcode', 'barcode', 'both']) {
      await p.getByLabel('Label Size').selectOption(size); await p.getByLabel('Code Type').selectOption(code); await p.waitForTimeout(700);
      const r = await p.locator('[data-label]').first().evaluate((e) => {
        const o = e.getBoundingClientRect(); const k = [...e.children].map((c) => c.getBoundingClientRect());
        return { shape: `${Math.round(o.width)}x${Math.round(o.height)}`, inside: k.every((b) => b.left >= o.left - 1 && b.right <= o.right + 1 && b.top >= o.top - 1 && b.bottom <= o.bottom + 1 && b.height > 3),
          apart: k.every((a, i) => k.every((b, j) => i >= j || a.bottom <= b.top + 1 || b.bottom <= a.top + 1 || a.right <= b.left + 1 || b.right <= a.left + 1)) };
      });
      shapes[size] = r.shape;
      ok(r.inside && r.apart, `${size} / ${code}: everything inside the label, nothing overlaps (${r.shape})`);
      await p.locator('[data-label]').first().screenshot({ path: path.join(shots, `label-${size}-${code}.png`) });
    }
  }
  // read the codes back from the print page, as a scanner would
  for (const size of ['small', 'medium', 'large', 'a4_sheet']) {
    await p.getByLabel('Label Size').selectOption(size); await p.getByLabel('Code Type').selectOption('both'); await p.waitForTimeout(600);
    w = await printed();
    const read = await w.evaluate(async () => {
      if (!('BarcodeDetector' in window)) return null;
      const el = document.querySelector('.label'); const r = el.getBoundingClientRect(); const k = 6;
      const c = document.createElement('canvas'); c.width = r.width * k; c.height = r.height * k; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      for (const i of el.querySelectorAll('img')) { const b = i.getBoundingClientRect(); x.drawImage(i, (b.x - r.x) * k, (b.y - r.y) * k, b.width * k, b.height * k); }
      return (await new BarcodeDetector({ formats: ['qr_code', 'code_128'] }).detect(c)).map((d) => d.rawValue);
    }).catch((e) => ['error ' + e.message]);
    await w.close();
    if (!read) console.log(`  (this browser cannot read codes, ${size} not checked)`);
    else ok(read.includes('QAT-BOX') && read.some((v) => v.includes('"sku":"QAT-BOX"')), `${size}: QR code and barcode can be read back ${read.length}`);
  }
  ok(new Set(Object.values(shapes)).size === 4, 'the preview shows the chosen size');
  const pdf = async () => { const [d] = await Promise.all([p.waitForEvent('download'), p.click('button:has-text("Download PDF")')]); return fs.readFileSync(await d.path()); };
  const pagesIn = (b) => (b.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
  let doc = await pdf(); fs.writeFileSync(path.join(shots, 'labels-a4.pdf'), doc);
  ok(pagesIn(doc) === 1, `A4 sheet: 30 labels make ${pagesIn(doc)} PDF page`);
  w = await printed(); doc = await w.pdf({ preferCSSPageSize: true }); fs.writeFileSync(path.join(shots, 'labels-a4-print.pdf'), doc);
  ok(pagesIn(doc) === 1, `A4 sheet: 30 labels print on ${pagesIn(doc)} page`); await w.close();
  await p.getByLabel('Number of labels').fill('31'); await p.waitForTimeout(1200);
  ok(pagesIn(await pdf()) === 2, '31 labels make 2 PDF pages');
  w = await printed(); ok(pagesIn(await w.pdf({ preferCSSPageSize: true })) === 2, '31 labels print on 2 pages'); await w.close();

  console.log('== Receipts');
  const pay = await call('POST', '/payments', t, { referenceType: 'other', paymentType: 'received', amount: 10, paymentMethod: 'cash', paymentDate: new Date(), party: { type: 'customer', name: XSS }, notes: XSS });
  await go('/receipts');
  const dl = p.locator('tbody tr button[title*="ownload"]').first();
  ok(await dl.count() === 1, 'receipt listed ' + (pay.j.data ? '' : pay.j.message));
  if (await dl.count()) {
    [w] = await Promise.all([ctx.waitForEvent('page'), dl.click()]); await w.waitForTimeout(600);
    ok(await w.evaluate(() => !window.__xss && document.body.innerText.includes('<img src=x')), 'a script in a customer name or note does not run on the receipt'); await w.close();
  }

  console.log('== Screen widths');
  for (const width of [373, 812, 1047, 1550]) {
    await p.setViewportSize({ width, height: 800 });
    for (const url of ['/movements', '/transfers', '/labels?product=' + box._id]) {
      await go(url);
      if (url === '/movements') { await p.click('button:has-text("More Filters")'); await p.waitForTimeout(200); }
      const cut = await p.evaluate(() => [...document.querySelectorAll('main p, main button, main select, main span')].filter((e) => {
        const b = e.getBoundingClientRect(); if (!b.width || e.closest('table, [data-label], .truncate')) return false;
        if (e.tagName === 'SELECT') { const c = document.createElement('canvas').getContext('2d'); const s = getComputedStyle(e); c.font = s.font; return c.measureText(e.selectedOptions[0]?.text || '').width > e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) + 1; }
        return b.right > window.innerWidth + 1 || (e.children.length === 0 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline');
      }).map((e) => (e.innerText || e.tagName).slice(0, 25)));
      ok(await fits() <= 0 && cut.length === 0, `${width}px ${url.split('?')[0]}: fits, nothing cut off ${cut.slice(0, 4).join(' | ')}`);
      await shot(`${width}${url.split('?')[0].replace('/', '-')}`);
    }
    await go('/transfers'); await p.locator('button:has-text("Transfer")').first().click(); await p.waitForTimeout(300);
    const wide = (await dlg.getByLabel('Product 1').boundingBox()).width;
    ok(await fits() <= 0 && wide > 220, `${width}px: product picker is ${Math.round(wide)}px wide`);
    if (width === 373) await shot('373-transfer-form');
  }
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join(' | '));
  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
  process.exit(process.exitCode || 0); // some Chrome versions never report that they closed
})().catch((e) => { console.log('FAILED ' + e.stack); process.exit(1); });
