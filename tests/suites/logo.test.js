// Organization logo: optional at creation (in the browser), shown on the invoice page and in the PDF.
const fs = require('fs');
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
  const browser = await chromium.launch({ executablePath: require('../lib/env').CHROME });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  // a 600x300 logo made in the browser (bigger than stored size, so shrinking is tested)
  const logoFile = path.join(require('../lib/env').OUT, 'test-logo.png');
  await p.goto(B + '/login', { waitUntil: 'networkidle' });
  const png = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#0a7'; g.fillRect(0, 0, 600, 300); g.fillStyle = '#fff'; g.font = 'bold 120px sans-serif'; g.fillText('LOGO', 120, 200); return c.toDataURL('image/png'); });
  fs.writeFileSync(logoFile, Buffer.from(png.split(',')[1], 'base64'));

  // super admin creates two organizations in the browser: one with a logo, one without
  await p.fill('#email', 'owner@growinch.test'); await p.fill('#password', 'Super@12345'); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login')); await p.waitForTimeout(1200);
  const create = async (name, email, withLogo) => {
    await p.goto(B + '/admin/organizations', { waitUntil: 'networkidle' });
    await p.click('button:has-text("Add Organization")');
    if (withLogo) {
      await p.setInputFiles('input[aria-label="Organization logo"]', logoFile);
      await p.waitForSelector('img[alt="Logo preview"]');
    }
    await p.fill('#org-name', name); await p.fill('#org-admin-name', name + ' Admin'); await p.fill('#org-admin-email', email); await p.fill('#org-admin-password', 'Test@12345');
    if (withLogo) await p.screenshot({ path: path.join(shots, 'create-org-logo.png') });
    await p.click('form button[type="submit"]');
    await p.waitForSelector('text=Organization created', { timeout: 10000 });
  };
  await create('Logo Foods', 'admin@logofoods.test', true);
  await create('Plain Traders', 'admin@plain.test', false);
  ok(true, 'two organizations created in the browser (one with logo, one without)');

  for (const [email, expectLogo] of [['admin@logofoods.test', true], ['admin@plain.test', false]]) {
    const t = await login(email, 'Test@12345');
    const me = (await call('GET', '/auth/me', t)).j.tenant;
    ok(!!me.settings?.logo === expectLogo && (!expectLogo || me.settings.logo.length < 700 * 1024), `${me.name}: logo ${expectLogo ? 'stored (' + Math.round(me.settings.logo.length / 1024) + ' KB)' : 'not set'}`);
    // an invoice
    const cust = await call('POST', '/customers', t, { name: 'Ravi Stores', phone: '9876543210', address: { city: 'Madurai', state: 'Tamil Nadu' } });
    const prod = await call('POST', '/products', t, { name: 'Water 1L', sku: 'W1L', unitPrice: 20, quantity: 100 });
    const inv = await call('POST', '/invoices', t, {
      customer: { name: 'Ravi Stores', phone: '9876543210' }, customerId: cust.j.data?._id,
      items: [{ product: prod.j.data._id, productName: 'Water 1L', quantity: 2, rate: 20, taxRate: 0, taxableAmount: 40, taxAmount: 0, totalAmount: 40 }],
      subtotal: 40, grandTotal: 40, status: 'confirmed',
    });
    ok(inv.s === 201, `${me.name}: invoice created ${inv.j.data?.invoiceNumber || inv.j.message}`);
    // invoice page + PDF in the browser
    const q = await (await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true })).newPage();
    q.on('pageerror', (e) => errs.push(e.message));
    await q.goto(B + '/login', { waitUntil: 'networkidle' });
    await q.fill('#email', email); await q.fill('#password', 'Test@12345'); await q.keyboard.press('Enter');
    await q.waitForURL((u) => !u.pathname.startsWith('/login')); await q.waitForTimeout(1000);
    await q.goto(B + `/invoices/${inv.j.data._id}`, { waitUntil: 'networkidle' }); await q.waitForTimeout(800);
    const img = await q.locator(`.card img[alt="${me.name}"]`).count();
    ok((img === 1) === expectLogo, `${me.name}: invoice page ${expectLogo ? 'shows' : 'has no'} logo`);
    if (expectLogo) await q.screenshot({ path: path.join(shots, 'invoice-logo.png'), clip: { x: 260, y: 64, width: 1106, height: 330 } });
    const [dl] = await Promise.all([q.waitForEvent('download', { timeout: 15000 }), q.click('button:has-text("PDF")').catch(() => q.click('button:has-text("Download")'))]);
    const pdfPath = path.join(require('../lib/env').OUT, `inv-${expectLogo ? 'logo' : 'plain'}.pdf`);
    await dl.saveAs(pdfPath);
    const pdf = fs.readFileSync(pdfPath, 'latin1');
    ok(/\/Subtype\s*\/Image/.test(pdf) === expectLogo, `${me.name}: downloaded PDF ${expectLogo ? 'contains the logo image' : 'has no image'} (${Math.round(pdf.length / 1024)} KB)`);
  }
  console.log('  page errors:', errs.length ? errs : 'none');
  await browser.close();
})().catch((e) => { console.error('FAILED', e.message.split('\n')[0]); process.exit(1); });
