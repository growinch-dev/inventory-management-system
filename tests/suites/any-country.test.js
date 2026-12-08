// Any country: new Add Organization form (search country, own tax rates), Country & tax dialog,
// products without barcode / QR, invoices in other currencies.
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
  const browser = await chromium.launch({ executablePath: require('../lib/env').CHROME });
  const errs = [];
  const page = async (email, pw, width = 1366, height = 900) => {
    const p = await (await browser.newContext({ viewport: { width, height } })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(B + '/login', { waitUntil: 'networkidle' });
    await p.fill('#email', email); await p.fill('#password', pw); await p.keyboard.press('Enter');
    await p.waitForURL((u) => !u.pathname.startsWith('/login')); await p.waitForLoadState('networkidle'); await p.waitForTimeout(1000);
    return p;
  };

  console.log('== New organization form (super admin)');
  const s = await page('owner@growinch.test', 'Super@12345');
  const create = async (name, email, country, custom) => {
    await s.goto(B + '/admin/organizations', { waitUntil: 'networkidle' });
    await s.click('button:has-text("Add Organization")');
    await s.click('button[aria-labelledby="org-country-label"]');
    await s.fill('#org-country-search', country);
    await s.locator('[role="option"]').first().click();
    if (custom) {
      await s.check('text=Use our own tax name / rates');
      await s.fill('#org-taxname', custom.taxName);
      await s.fill('#org-taxid', custom.taxIdLabel);
      await s.fill('#org-rates', custom.rates);
      await s.selectOption('#org-default', String(custom.def));
    }
    await s.fill('#org-name', name); await s.fill('#org-admin-name', name + ' Admin');
    await s.fill('#org-admin-email', email);
    await s.click('button:has-text("Generate")');
    const pw = await s.inputValue('#org-admin-password');
    await s.selectOption('#org-user-limit', { index: 0 }).catch(() => {});
    await s.screenshot({ path: path.join(shots, `create-org-${country}.png`) });
    await s.click('form button[type="submit"]');
    await s.waitForSelector('text=Organization created', { timeout: 10000 });
    await s.screenshot({ path: path.join(shots, `created-org-${country}.png`) });
    await s.click('button:has-text("Done")');
    return pw;
  };
  const pwDE = await create('Berlin Wasser GmbH', 'admin@berlin.test', 'germany');
  const pwFJ = await create('Suva Springs', 'admin@suva.test', 'fiji', { taxName: 'VAT', taxIdLabel: 'TIN', rates: '0, 15', def: 15 });
  ok(pwDE.length >= 10 && /@\d\d$/.test(pwDE), 'Generate makes a strong password');
  const orgs = (await call('GET', '/admin/tenants', sa)).j.data;
  const DE = orgs.find((o) => o.name === 'Berlin Wasser GmbH');
  const FJ = orgs.find((o) => o.name === 'Suva Springs');
  ok(DE && DE.countryCode === 'DE' && !DE.taxSettings, 'Germany organization created (country defaults)');
  ok(FJ && FJ.countryCode === 'FJ' && FJ.taxSettings && FJ.taxSettings.taxName === 'VAT' && FJ.taxSettings.defaultTaxRate === 15 && FJ.taxSettings.taxRates.join() === '0,15',
    `Fiji organization with own tax: ${JSON.stringify(FJ && FJ.taxSettings)}`);
  ok((await call('POST', '/admin/tenants', sa, { companyName: 'Bad Tax', adminName: 'x', adminEmail: 'x@badtax.test', adminPassword: 'Test@12345', countryCode: 'FJ', taxSettings: { taxRates: [5], defaultTaxRate: 9 } })).s === 400, 'usual rate not in the list is refused');

  console.log('== Products without barcode / QR');
  const tDE = await login('admin@berlin.test', pwDE);
  const tFJ = await login('admin@suva.test', pwFJ);
  const a = (await call('POST', '/products', tFJ, { name: 'Coconut Water', unitPrice: 10, quantity: 20 })).j.data;
  const b = await call('POST', '/products', tFJ, { name: 'Spring Water', unitPrice: 5, quantity: 20, barcode: '' });
  const c = await call('POST', '/products', tFJ, { name: 'Soda', unitPrice: 5, quantity: 20, barcode: '   ' });
  ok(a && !a.barcode && !a.qrCode && a.taxRate === 15, `no barcode, no QR stored, tax ${a && a.taxRate}% (Fiji own rate)`);
  ok(b.s === 201 && c.s === 201 && !b.j.data.barcode && !c.j.data.barcode, 'two more products with blank barcodes: no clash');
  const d = await call('POST', '/products', tFJ, { name: 'Juice', unitPrice: 5, barcode: '8901234567890' });
  ok(d.s === 201 && d.j.data.barcode === '8901234567890', 'a real barcode is still kept');
  const lab = await call('GET', `/products/${a._id}/qrcode`, tFJ);
  ok(lab.s === 200 || lab.s === 404, `QR on request still answers (${lab.s})`);

  console.log('== Invoices in other countries');
  const inv = (await call('POST', '/invoices', tFJ, { customer: { name: 'Shop' }, items: [{ product: a._id, quantity: 2, rate: 10 }] })).j.data;
  ok(inv && inv.grandTotal === 23 && /Dollars/.test(inv.amountInWords), `Fiji invoice: 20 + 15% VAT = ${inv && inv.grandTotal}, "${inv && inv.amountInWords}"`);
  const pDE = (await call('POST', '/products', tDE, { name: 'Mineralwasser', unitPrice: 100, quantity: 10 })).j.data;
  const invDE = (await call('POST', '/invoices', tDE, { customer: { name: 'Laden' }, items: [{ product: pDE._id, quantity: 1, rate: 100 }] })).j.data;
  ok(pDE.taxRate === 19 && invDE.grandTotal === 119 && /Euros/.test(invDE.amountInWords), `Germany: 19% MwSt, total ${invDE.grandTotal}, "${invDE.amountInWords}"`);

  console.log('== Fiji admin in the browser');
  const f = await page('admin@suva.test', pwFJ);
  await f.goto(B + '/products/new', { waitUntil: 'networkidle' }); await f.waitForTimeout(500);
  const opts = await f.locator('select').evaluateAll((ss) => ss.map((x) => [...x.options].map((o) => o.text).join('|')).filter((x) => x.includes('%')));
  ok(opts.some((x) => x.endsWith('|0%|15%')), `product form tax rates: ${opts.join(' / ')}`);
  await f.getByLabel(/Product Name/).fill('Ice Block');
  await f.getByLabel(/Unit Price/).fill('3');
  await f.click('button:has-text("Create Product")');
  await f.waitForSelector('text=Product created successfully', { timeout: 10000 }).catch(() => {});
  const ice = (await call('GET', '/products?search=Ice', tFJ)).j.data.find((x) => x.name === 'Ice Block');
  ok(ice && !ice.barcode && !ice.qrCode, 'product saved in the browser with no barcode');
  await f.goto(B + '/products', { waitUntil: 'networkidle' }); await f.waitForTimeout(600);
  const txt = await f.locator('main').innerText();
  ok(/FJ\$|\$\s?10/.test(txt) && !txt.includes('₹'), 'product list shows dollars, no ₹');
  await f.goto(B + '/labels', { waitUntil: 'networkidle' }); await f.waitForTimeout(600);
  ok((await f.locator('main').innerText()).includes('Coconut Water'), 'Labels page lists the product (QR made there)');
  await f.goto(B + `/invoices/${inv._id}`, { waitUntil: 'networkidle' }); await f.waitForTimeout(800);
  const it = await f.locator('main').innerText();
  ok(/VAT/.test(it) && !/CGST|SGST/.test(it), 'invoice page: "VAT", no CGST/SGST');

  console.log('== Country & tax dialog');
  await s.goto(B + '/admin/organizations', { waitUntil: 'networkidle' }); await s.waitForTimeout(600);
  await s.locator('xpath=//h3[normalize-space()="Berlin Wasser GmbH"]/ancestor::div[.//button[normalize-space()="Change"]][1]//button[normalize-space()="Change"]').click();
  await s.click('button[aria-labelledby="edit-country-label"]');
  await s.fill('#edit-country-search', 'kenya');
  await s.locator('[role="option"]').first().click();
  await s.screenshot({ path: path.join(shots, 'country-dialog-kenya.png') });
  await s.click('button:has-text("Save")');
  await s.waitForTimeout(1000);
  const DE2 = (await call('GET', '/admin/tenants', sa)).j.data.find((o) => o.name === 'Berlin Wasser GmbH');
  ok(DE2.countryCode === 'KE', `country changed to ${DE2.countryCode}`);
  const pKE = (await call('POST', '/products', tDE, { name: 'Maji', unitPrice: 100 })).j.data;
  ok(pKE.taxRate === 16, `new products now get Kenya VAT ${pKE.taxRate}%`);
  await s.selectOption('#f-country', 'FJ'); await s.waitForTimeout(300);
  ok((await s.locator('h3').allTextContents()).includes('Suva Springs'), 'filter lists Fiji');

  console.log('== Phone: new organization form');
  const ph = await page('owner@growinch.test', 'Super@12345', 390, 844);
  await ph.goto(B + '/admin/organizations', { waitUntil: 'networkidle' });
  await ph.click('button:has-text("Add Organization")'); await ph.waitForTimeout(400);
  const wide = await ph.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  await ph.screenshot({ path: path.join(shots, 'create-org-phone.png') });
  ok(!wide, 'phone: form fits the screen');
  console.log('  page errors:', errs.length ? errs : 'none');
  if (errs.length) process.exitCode = 1;
  await browser.close();
})().catch((e) => { console.error('FAILED', e.stack.split('\n').slice(0, 3).join(' | ')); process.exit(1); });
