// Country per organization: tax system, currency, labels, invoices, POS, filters.
const fs = require('fs');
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

const ORGS = [
  ['IN', 'Chennai Aqua', 'admin@in.test', 18, 'GST', 'Rupees'],
  ['AE', 'Dubai Water LLC', 'admin@ae.test', 5, 'VAT', 'Dirhams'],
  ['LK', 'Colombo Drinks', 'admin@lk.test', 18, 'VAT', 'Rupees'],
  ['MY', 'KL Minerals Sdn Bhd', 'admin@my.test', 8, 'SST', 'Ringgit'],
  ['SG', 'Lion City Water', 'admin@sg.test', 9, 'GST', 'Dollars'],
];

(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  const sa = await login('owner@growinch.test', 'Super@12345');
  ok((await call('POST', '/admin/tenants', sa, { companyName: 'Bad Land', adminName: 'x', adminEmail: 'x@bad.test', adminPassword: 'Test@12345', countryCode: 'XX' })).s === 400, 'unknown country refused');

  console.log('== One organization per country: product, invoice, POS');
  const tok = {};
  for (const [code, name, email, rate, tax, words] of ORGS) {
    const c = await call('POST', '/admin/tenants', sa, { companyName: name, adminName: name + ' Admin', adminEmail: email, adminPassword: 'Test@12345', countryCode: code, userLimit: 10 });
    const t = tok[code] = await login(email, 'Test@12345');
    const me = (await call('GET', '/auth/me', t)).j.tenant;
    const p = (await call('POST', '/products', t, { name: 'Water 1L', sku: 'W1', unitPrice: 100, quantity: 50 })).j.data;
    const inv = (await call('POST', '/invoices', t, { customer: { name: 'Shop' }, items: [{ product: p._id, quantity: 2, rate: 100 }] })).j.data;
    const pos = (await call('POST', '/invoices/pos-sale', t, { items: [{ product: p._id, quantity: 1 }], customer: { name: 'Walk-in' }, paymentMethod: 'cash' })).j.data;
    const split = code === 'IN';
    const tb = inv.taxBreakdown;
    const taxOk = split ? tb.cgst.amount === 18 && tb.sgst.amount === 18 && tb.igst.amount === 0 : tb.igst.amount === 2 * rate && tb.cgst.amount === 0;
    ok(c.s === 201 && me.countryCode === code && p.taxRate === rate && inv.grandTotal === 200 + 2 * rate && taxOk && inv.amountInWords.includes(words) && pos.items[0].taxRate === rate,
      `${code} ${name}: product ${p.taxRate}% ${tax}, invoice ${inv.grandTotal} ${split ? `CGST ${tb.cgst.amount} + SGST ${tb.sgst.amount}` : `${tax} ${tb.igst.amount}`}, "${inv.amountInWords}"`);
  }
  const orgs = (await call('GET', '/admin/tenants', sa)).j.data;
  const AE = orgs.find((o) => o.countryCode === 'AE');
  ok(orgs.filter((o) => o.countryName).length === orgs.length && AE.countryName === 'United Arab Emirates', 'organization list shows each country');

  console.log('== Sub-organization and changing the country');
  await call('PUT', `/admin/tenants/${AE.id}/sub-org-limit`, sa, { limit: 1 });
  const sub = await call('POST', '/tenant/organizations', tok.AE, { name: 'Dubai Water Unit 2' });
  ok((await call('GET', '/auth/me', tok.AE, null, sub.j.data.id)).j.tenant.countryCode === 'AE', 'sub-organization uses the main company country (AE)');
  const LK = orgs.find((o) => o.countryCode === 'LK');
  const ch = await call('PUT', `/admin/tenants/${LK.id}/country`, sa, { countryCode: 'SG' });
  const lkP = (await call('POST', '/products', tok.LK, { name: 'New item', sku: 'N1', unitPrice: 10 })).j.data;
  ok(ch.s === 200 && lkP.taxRate === 9, 'country changed LK -> SG: new products get 9% GST (' + ch.j.message + ')');
  await call('PUT', `/admin/tenants/${LK.id}/country`, sa, { countryCode: 'LK' });
  ok((await call('PUT', `/admin/tenants/${LK.id}/country`, sa, { countryCode: 'ZZ' })).s === 400, 'unknown country refused on change');

  // ---------- browser ----------
  const browser = await chromium.launch({ executablePath: require('../lib/env').CHROME });
  const errs = [];
  const page = async (email) => {
    const p = await (await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(B + '/login', { waitUntil: 'networkidle' });
    await p.fill('#email', email); await p.fill('#password', email.startsWith('owner') ? 'Super@12345' : 'Test@12345'); await p.keyboard.press('Enter');
    await p.waitForURL((u) => !u.pathname.startsWith('/login')); await p.waitForLoadState('networkidle'); await p.waitForTimeout(1200);
    return p;
  };
  console.log('== UAE company in the browser');
  const ae = await page('admin@ae.test');
  await ae.goto(B + '/products', { waitUntil: 'networkidle' }); await ae.waitForTimeout(600);
  const prodText = await ae.locator('main').innerText();
  ok(/AED\s?100/.test(prodText) && !prodText.includes('₹'), 'Products: prices in AED, no ₹');
  await ae.goto(B + '/products/new', { waitUntil: 'networkidle' }); await ae.waitForTimeout(500);
  const taxOpts = await ae.locator('select').evaluateAll((ss) => ss.map((s) => [...s.options].map((o) => o.text).join('|')).filter((x) => x.includes('%')));
  const formText = await ae.locator('main').innerText();
  ok(taxOpts.some((x) => x.endsWith('0%|5%') && !x.includes('18%')) && /HS Code/.test(formText) && !/HSN/.test(formText), `product form: tax rates ${taxOpts.find((x) => x.includes('%'))}, "HS Code"`);
  await ae.goto(B + '/customers', { waitUntil: 'networkidle' });
  await ae.click('button:has-text("Add Customer")').catch(() => {});
  await ae.waitForTimeout(500);
  const custText = await ae.locator('body').innerText();
  ok(/TRN/.test(custText) && !/GSTIN|GST Number/.test(custText), 'customer form: "TRN" (no GSTIN)');
  const aeInv = (await call('GET', '/invoices', tok.AE)).j.data.find((i) => i.notes !== 'POS Sale');
  await ae.goto(B + `/invoices/${aeInv._id}`, { waitUntil: 'networkidle' }); await ae.waitForTimeout(800);
  const invText = await ae.locator('main').innerText();
  ok(/VAT/.test(invText) && !/CGST|SGST|IGST/.test(invText) && /AED\s?210/.test(invText) && !invText.includes('₹'), 'invoice page: "VAT", no CGST/SGST, total AED 210');
  await ae.screenshot({ path: path.join(shots, 'invoice-uae.png'), clip: { x: 260, y: 64, width: 1106, height: 836 } });
  const [dl] = await Promise.all([ae.waitForEvent('download', { timeout: 15000 }), ae.click('button:has-text("Download PDF")')]);
  const pdfFile = path.join(require('../lib/env').OUT, 'inv-uae.pdf'); await dl.saveAs(pdfFile);
  const pdf = fs.readFileSync(pdfFile, 'latin1');
  ok(pdf.includes('AED') && pdf.includes('VAT') && !pdf.includes('CGST'), 'PDF: AED and VAT, no CGST');
  await ae.goto(B + '/pos', { waitUntil: 'networkidle' }); await ae.waitForTimeout(600);
  await ae.locator('input[placeholder="Search products by name or SKU..."]').click();
  await ae.keyboard.type('W1'); await ae.locator('text=Water 1L').first().click(); await ae.waitForTimeout(300);
  const posText = await ae.locator('body').innerText();
  ok(/Pay AED\s?105/.test(posText) && /VAT/.test(posText), 'POS: "Pay AED 105" with VAT');
  await ae.goto(B + '/', { waitUntil: 'networkidle' }); await ae.waitForTimeout(800);
  ok(!(await ae.locator('main').innerText()).includes('₹'), 'dashboard: no ₹');
  await ae.goto(B + '/settings', { waitUntil: 'networkidle' }); await ae.waitForTimeout(600);
  await ae.locator('main button').filter({ hasText: /^Company$/ }).first().click(); await ae.waitForTimeout(500);
  ok((await ae.locator('text=United Arab Emirates').count()) >= 1, 'Settings shows the country');

  console.log('== India company keeps GST');
  const ind = await page('admin@in.test');
  const inInv = (await call('GET', '/invoices', tok.IN)).j.data.find((i) => i.notes !== 'POS Sale');
  await ind.goto(B + `/invoices/${inInv._id}`, { waitUntil: 'networkidle' }); await ind.waitForTimeout(800);
  const inText = await ind.locator('main').innerText();
  ok(/CGST/.test(inText) && /SGST/.test(inText) && /₹\s?236/.test(inText) && /GSTIN|GST/.test(inText), 'India invoice: CGST + SGST, ₹236');
  const [dl2] = await Promise.all([ind.waitForEvent('download', { timeout: 15000 }), ind.click('button:has-text("Download PDF")')]);
  const pdf2File = path.join(require('../lib/env').OUT, 'inv-in.pdf'); await dl2.saveAs(pdf2File);
  ok(fs.readFileSync(pdf2File, 'latin1').includes('Rs.'), 'India PDF writes "Rs." (the PDF font has no ₹ sign)');

  console.log('== Super admin: create with a country + filters');
  const s = await page('owner@growinch.test');
  await s.goto(B + '/admin/organizations', { waitUntil: 'networkidle' }); await s.waitForTimeout(600);
  await s.click('button:has-text("Add Organization")');
  await s.click('button[aria-labelledby="org-country-label"]'); await s.fill('#org-country-search', 'malaysia');
  await s.click('[role="option"]:has-text("Malaysia")');
  const hint = await s.locator('form section:has-text("Country & tax")').innerText();
  await s.fill('#org-name', 'Penang Pure Water'); await s.fill('#org-admin-name', 'Penang Admin'); await s.fill('#org-admin-email', 'admin@penang.test'); await s.fill('#org-admin-password', 'Test@12345');
  await s.screenshot({ path: path.join(shots, 'create-org-country.png') });
  await s.click('form button[type="submit"]'); await s.waitForSelector('text=Organization created', { timeout: 10000 });
  const pen = (await call('GET', '/admin/tenants', sa)).j.data.find((o) => o.name === 'Penang Pure Water');
  ok(pen && pen.countryCode === 'MY' && /SST/.test(hint), `created in the browser with country Malaysia (form shows SST: ${/SST/.test(hint)})`);
  await s.click('button[aria-label="Close"]').catch(() => {});
  await s.goto(B + '/admin/organizations', { waitUntil: 'networkidle' }); await s.waitForTimeout(800);
  const count = async () => Number((await s.locator('text=/^Showing \\d+ of/').textContent()).match(/Showing (\d+)/)[1]);
  const all = await count();
  await s.selectOption('#f-country', 'MY'); await s.waitForTimeout(300);
  const my = await count();
  const titles = await s.locator('h3').allTextContents();
  ok(my === 2 && titles.includes('KL Minerals Sdn Bhd') && titles.includes('Penang Pure Water') && !titles.includes('Chennai Aqua'), `filter Country = Malaysia: ${my} of ${all}`);
  await s.fill('#f-q', 'penang'); await s.waitForTimeout(300);
  ok((await count()) === 1, 'search "penang" within Malaysia: 1');
  await s.click('text=Clear filters'); await s.waitForTimeout(300);
  ok((await count()) === all, 'clear filters: all again');
  await s.selectOption('#f-licence', 'none'); await s.waitForTimeout(300);
  ok((await count()) === all, 'filter licence "Not required" (no licences in this test): all');
  await s.selectOption('#f-licence', ''); await s.selectOption('#f-country', 'AE'); await s.waitForTimeout(300);
  await s.screenshot({ path: path.join(shots, 'org-filters.png') });
  ok((await count()) === 2, 'filter UAE: the company and its sub-organization');
  console.log('  page errors:', errs.length ? errs : 'none');
  await browser.close();
})().catch((e) => { console.error('FAILED', e.stack.split('\n').slice(0, 3).join(' | ')); process.exit(1); });
