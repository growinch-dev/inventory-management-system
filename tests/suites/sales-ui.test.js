// Sales in the browser, the way a user does it: create an invoice in the form (Save & Send and
// Save as Draft), check what was saved, move it through its statuses and check stock and reports.
const path = require('path');
const { chromium } = require('playwright-core');
const { B, CHROME, OUT } = require('../lib/env');

const call = async (method, url, token, body) => {
  const h = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = 'Bearer ' + token;
  const r = await fetch(B + '/api' + url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => ({})) };
};
const ok = (c, m) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1; };
const near = (a, b) => Math.abs(Number(a) - Number(b)) < 0.01;

(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  const t = (await call('POST', '/auth/login', null, { email: 'owner@click.test', password: 'Test@12345' })).j.token;
  const products = (await call('GET', '/products?limit=100', t)).j.data;
  const can = products.find((p) => /20 Litre Water Can/.test(p.name));
  const cust = (await call('GET', '/customers', t)).j.data.find((c) => c.name === 'Meenakshi Agencies');
  ok(can && cust, `sample product "${can?.name}" and customer "${cust?.name}" found`);
  const qty0 = can.quantity;
  const rate = Number(can.unitPrice);
  const tax = Number(can.taxRate ?? 0);

  const browser = await chromium.launch({ executablePath: CHROME });
  const p = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(B + '/login', { waitUntil: 'networkidle' });
  await p.fill('#email', 'owner@click.test'); await p.fill('#password', 'Test@12345'); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login')); await p.waitForTimeout(1000);

  const fillInvoice = async (q) => {
    await p.goto(B + '/invoices/new', { waitUntil: 'networkidle' }); await p.waitForTimeout(500);
    await p.fill('input[placeholder="Search customers..."]', 'Meenakshi'); await p.waitForTimeout(500);
    await p.locator('button:has-text("Meenakshi Agencies")').first().click();
    await p.fill('input[placeholder="Search products..."]', '20 Litre'); await p.waitForTimeout(500);
    await p.locator('text=/SKU: .*20L/').first().click(); await p.waitForTimeout(300);
    const qtyBox = p.locator('main table input[type="number"]').first();
    await qtyBox.fill(String(q));
    await p.waitForTimeout(300);
  };

  console.log('== Save & Send from the invoice form');
  await fillInvoice(3);
  const shown = await p.locator('main').innerText();
  const expect = 3 * rate * (1 + tax / 100);
  await p.screenshot({ path: path.join(OUT, 'shots', 'sales-form.png') });
  const [resp] = await Promise.all([
    p.waitForResponse((r) => r.url().endsWith('/api/invoices') && r.request().method() === 'POST', { timeout: 15000 }).catch(() => null),
    p.click('button:has-text("Save & Send")'),
  ]);
  const body = resp ? await resp.json().catch(() => ({})) : {};
  ok(resp && resp.status() === 201, `invoice saved (HTTP ${resp && resp.status()}${body.message ? ': ' + body.message : ''})`);
  await p.waitForTimeout(1200);
  const inv = body.data && (await call('GET', `/invoices/${body.data._id}`, t)).j.data;
  ok(inv && inv.customer?.name === 'Meenakshi Agencies', `customer saved: ${inv?.customer?.name}`);
  ok(inv && inv.items?.[0]?.quantity === 3 && near(inv.items[0].rate, rate), `line saved: qty ${inv?.items?.[0]?.quantity} x ${inv?.items?.[0]?.rate}`);
  ok(inv && near(inv.grandTotal, expect), `grand total ${inv?.grandTotal} = 3 x ${rate} + ${tax}% tax = ${expect}`);
  ok(/₹/.test(shown), 'form showed the totals in the company currency');
  ok(inv && inv.status !== 'draft', `Save & Send does not leave a draft (status: ${inv?.status})`);

  console.log('== Invoice page: statuses, stock, payment');
  await p.goto(B + `/invoices/${inv._id}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
  const detail = await p.locator('main').innerText();
  ok(detail.includes(inv.invoiceNumber) && detail.includes('Meenakshi Agencies'), `invoice page shows ${inv.invoiceNumber}`);
  const btns = (await p.locator('main button').allInnerTexts()).map((s) => s.trim()).filter(Boolean);
  ok(btns.some((b) => /Paid/i.test(b)), `invoice page offers "Mark as Paid" (buttons: ${btns.join(' | ')})`);
  await p.locator('main button', { hasText: /Mark as Paid/i }).first().click().catch(() => {});
  await p.selectOption('#payment-method', 'upi'); await p.click('[role="dialog"] button:has-text("Mark as Paid")');
  await p.waitForTimeout(1200);
  const paid = (await call('GET', `/invoices/${inv._id}`, t)).j.data;
  ok(paid.status === 'paid', `marked paid (status: ${paid.status})`);
  const qty1 = (await call('GET', `/products/${can._id}`, t)).j.data.quantity;
  ok(qty1 === qty0 - 3, `stock of the can went from ${qty0} to ${qty1} (3 sold)`);
  const sales = (await call('GET', '/reports/sales?range=all', t)).j.data;
  ok(sales && sales.summary && sales.summary.totalSales >= expect, `sales report includes it (total ${sales?.summary?.totalSales})`);

  console.log('== Save as Draft, then edit and send');
  await fillInvoice(2);
  const [r2] = await Promise.all([
    p.waitForResponse((r) => r.url().endsWith('/api/invoices') && r.request().method() === 'POST', { timeout: 15000 }).catch(() => null),
    p.click('button:has-text("Save as Draft")'),
  ]);
  const d = r2 ? (await r2.json().catch(() => ({}))).data : null;
  ok(d && d.status === 'draft', `draft saved (status: ${d?.status})`);
  const qty2 = (await call('GET', `/products/${can._id}`, t)).j.data.quantity;
  ok(qty2 === qty1, 'a draft does not take stock');
  if (d) {
    await p.goto(B + `/invoices/${d._id}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
    const b2 = (await p.locator('main button').allInnerTexts()).map((s) => s.trim()).filter(Boolean);
    ok(b2.some((b) => /Edit/i.test(b)), 'draft can be edited');
    const send = p.locator('main button', { hasText: /Sent|Send|Confirm/i }).first();
    ok(await send.count() > 0, `draft offers to send/confirm it (buttons: ${b2.join(' | ')})`);
    await send.click().catch(() => {});
    await p.waitForTimeout(1200);
    const after = (await call('GET', `/invoices/${d._id}`, t)).j.data;
    ok(after.status !== 'draft', `draft sent/confirmed from its page (status: ${after.status})`);
  }
  console.log('== Reports: Profit & Loss and Export');
  const dctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
  const q = await dctx.newPage(); q.on('pageerror', (e) => errs.push(e.message));
  await q.goto(B + '/login', { waitUntil: 'networkidle' });
  await q.fill('#email', 'owner@click.test'); await q.fill('#password', 'Test@12345'); await q.keyboard.press('Enter');
  await q.waitForURL((u) => !u.pathname.startsWith('/login')); await q.waitForTimeout(800);
  await q.goto(B + '/reports', { waitUntil: 'networkidle' });
  await q.getByRole('button', { name: 'Profit & Loss' }).click(); await q.waitForTimeout(1500);
  const plText = await q.locator('main').innerText();
  ok(/Net profit/i.test(plText) && /Expenses/.test(plText) && /Salary payments/.test(plText) && /GST collected/.test(plText), 'Profit & Loss shows tax, expenses, salaries and net profit');
  await q.screenshot({ path: path.join(OUT, 'shots', 'profit-loss.png') });
  for (const [tab, word] of [['Profit & Loss', 'Net Profit'], ['Purchase Report', 'Total Purchases'], ['Sales Report', 'Total Sales']]) {
    await q.getByRole('button', { name: tab }).click(); await q.waitForTimeout(1200);
    const [dl] = await Promise.all([q.waitForEvent('download', { timeout: 10000 }).catch(() => null), q.locator('main button', { hasText: 'Export' }).first().click()]);
    const file = dl ? path.join(OUT, 'export-' + tab.replace(/\W+/g, '-') + '.csv') : null;
    if (dl) await dl.saveAs(file);
    const csv = file ? require('fs').readFileSync(file, 'utf8') : '';
    const lines = csv.split(/\r?\n/).length;
    ok(lines > 4 && csv.includes(word), `Export of ${tab}: ${lines} lines, has "${word}"`);
  }
  console.log('  page errors:', errs.length ? errs : 'none');
  if (errs.length) process.exitCode = 1;
  await browser.close();
})().catch((e) => { console.error('FAILED', e.stack.split('\n').slice(0, 3).join(' | ')); process.exit(1); });
