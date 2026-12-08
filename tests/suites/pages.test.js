// Every screen opens without a crash, without a failing API call and without console errors
// (company admin of the demo company, including detail and edit pages and every report tab).
const { chromium } = require('playwright-core');
const { B, CHROME } = require('../lib/env');

(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  const browser = await chromium.launch({ executablePath: CHROME });
  const p = await (await browser.newContext({ viewport: { width: 1366, height: 860 } })).newPage();
  let issues = [];
  p.on('pageerror', (e) => issues.push(`crash: ${e.message.slice(0, 150)}`));
  p.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400) issues.push(`API ${r.status()} ${r.url().replace(B, '')}`); });
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) issues.push(`console: ${m.text().slice(0, 150)}`); });

  await p.goto(B + '/login', { waitUntil: 'networkidle' });
  await p.fill('#email', 'owner@click.test'); await p.fill('#password', 'Test@12345');
  await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'));
  const tok = await p.evaluate(() => localStorage.getItem('token'));
  const first = async (u) => {
    const j = await (await fetch(B + '/api' + u, { headers: { Authorization: 'Bearer ' + tok } })).json();
    const d = j.data;
    return (Array.isArray(d) ? d[0] : d)?._id;
  };
  const ids = {
    inv: await first('/invoices'), po: await first('/purchase-orders'), prod: await first('/products'), ten: await first('/tenders'),
    demo: await first('/demo-issues'), dc: await first('/delivery-challans'), pr: await first('/production'),
  };
  const routes = ['/', '/products', '/products/new', `/products/${ids.prod}/edit`, '/raw-materials', '/categories', '/customers', '/vendors', '/suppliers', '/warehouses',
    '/purchase-orders', '/purchase-orders/new', `/purchase-orders/${ids.po}`, `/purchase-orders/${ids.po}/edit`, '/production', '/production/new', `/production/${ids.pr}`,
    '/invoices', '/invoices/new', `/invoices/${ids.inv}`, `/invoices/${ids.inv}/edit`, '/delivery-challans', '/delivery-challans/new', `/delivery-challans/${ids.dc}`,
    '/pos', '/movements', '/transfers', '/labels', '/expenses', '/payments', '/receipts', '/investments', '/salaries', '/reports', '/users', '/settings',
    '/notifications', '/tenders', '/tenders/new', `/tenders/${ids.ten}`, '/demo-issues', '/demo-issues/new', `/demo-issues/${ids.demo}`, '/billing'];

  const check = (name) => {
    if (issues.length) { console.log(`  FAIL  ${name}: ${[...new Set(issues)].join(' | ')}`); process.exitCode = 1; } else console.log(`  PASS  ${name} opens without errors`);
    issues = [];
  };
  for (const r of routes) {
    issues = [];
    try { await p.goto(B + r, { waitUntil: 'networkidle', timeout: 30000 }); } catch { issues.push('timeout'); }
    await p.waitForTimeout(400);
    check(r.replace(/[0-9a-f]{24}/, ':id'));
  }
  for (const tab of ['Purchase Report', 'Inventory Report', 'Payment Report', 'Stock Movements', 'Expiry Report', 'Tender Report', 'Profit & Loss']) {
    await p.goto(B + '/reports', { waitUntil: 'networkidle' });
    issues = [];
    await p.getByRole('button', { name: tab }).click().catch(() => issues.push('tab not found'));
    await p.waitForTimeout(1200);
    check(`/reports - ${tab}`);
  }
  await browser.close();
})().catch((e) => { console.error('FAILED', e.message); process.exit(1); });
