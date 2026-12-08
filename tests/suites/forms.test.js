// Real mouse-click + keyboard typing test on every page and every "Add" popup.
// usage: node forms.test.js [width]. Fields that turn text into CAPITALS (SKU, batch no.) are fine.
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const B = require('../lib/env').B;
const WIDTH = Number(process.argv[2] || 1366);
const shots = path.join(require('../lib/env').OUT, 'shots', 'click');
fs.mkdirSync(shots, { recursive: true });

const PAGES = [
  '/products/new', '/invoices/new', '/purchase-orders/new', '/production/new', '/delivery-challans/new',
  '/demo-issues/new', '/tenders/new', '/pos', '/settings', '/products', '/invoices', '/customers', '/vendors',
  '/suppliers', '/warehouses', '/raw-materials', '/categories', '/expenses', '/investments', '/salaries',
  '/payments', '/receipts', '/transfers', '/movements', '/users', '/labels', '/reports', '/production',
  '/purchase-orders', '/delivery-challans', '/tenders', '/demo-issues', '/notifications',
];
// Buttons that open an "Add" popup on list pages
const ADD_BUTTON = /^(\+\s*)?(Add|New|Create|Record|Import)\b/i;

(async () => {
  const browser = await chromium.launch({ executablePath: require('../lib/env').CHROME });
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: 860 } });
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  const problems = [];
  let tested = 0;
  const perRoute = {};
  let currentRoute = '';

  // login with real typing
  await page.goto(B + '/login', { waitUntil: 'networkidle' });
  await page.click('#email'); await page.keyboard.type('owner@click.test');
  await page.click('#password'); await page.keyboard.type('Test@12345');
  await page.keyboard.press('Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });

  async function testInputs(where, scope) {
    const fields = scope.locator('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=date]):not([type=time]):not([type=month]):not([type=week]):not([type=datetime-local]):not([type=color]):not([readonly]):not([disabled]), textarea:not([readonly]):not([disabled])');
    const n = await fields.count();
    for (let i = 0; i < n; i++) {
      const f = fields.nth(i);
      if (!(await f.isVisible().catch(() => false))) continue;
      const label = (await f.getAttribute('placeholder')) || (await f.getAttribute('name')) || (await f.getAttribute('id')) || `field ${i + 1}`;
      const type = (await f.getAttribute('type')) || 'text';
      const text = type === 'number' ? '7' : type === 'email' ? 'a@b.co' : 'Ab1';
      tested++;
      perRoute[currentRoute] = (perRoute[currentRoute] || 0) + 1;
      try {
        await f.scrollIntoViewIfNeeded({ timeout: 2000 });
        await f.fill('');
        await f.click({ timeout: 3000 });
        const focused = await f.evaluate((el) => document.activeElement === el);
        if (!focused) { problems.push(`${where} · "${label}": click does not focus the box`); continue; }
        await page.keyboard.type(text);
        const v = await f.inputValue();
        if (!v.includes(text) && !v.includes(text.toUpperCase())) problems.push(`${where} · "${label}": typed "${text}" but box shows "${v}"`);
      } catch (e) {
        problems.push(`${where} · "${label}": ${e.message.split('\n')[0].slice(0, 160)}`);
      }
    }
  }

  for (const route of PAGES) {
    currentRoute = route;
    try { await page.goto(B + route, { waitUntil: 'networkidle', timeout: 30000 }); } catch {}
    await page.waitForTimeout(400);
    await testInputs(route, page.locator('main'));
    // open each Add/New popup on the page (not navigating ones), test its boxes, close it
    const buttons = page.locator('main button').filter({ hasText: ADD_BUTTON });
    const count = await buttons.count();
    for (let b = 0; b < count; b++) {
      const btn = buttons.nth(b);
      if (!(await btn.isVisible().catch(() => false))) continue;
      const name = (await btn.innerText()).trim().replace(/\s+/g, ' ');
      const url = page.url();
      try { await btn.click({ timeout: 3000 }); } catch (e) { problems.push(`${route} · button "${name}": ${e.message.split('\n')[0].slice(0, 120)}`); continue; }
      await page.waitForTimeout(500);
      if (page.url() !== url) { await page.goBack().catch(() => {}); await page.waitForTimeout(300); continue; }
      const dialog = page.locator('[role="dialog"], .fixed.inset-0').last();
      if (await dialog.isVisible().catch(() => false)) {
        await testInputs(`${route} › "${name}" popup`, dialog);
        await page.screenshot({ path: path.join(shots, (route.slice(1).replace(/\//g, '_') || 'home') + '-' + b + '.png') });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
        if (await dialog.isVisible().catch(() => false)) {
          const close = page.locator('[role="dialog"] button[aria-label*="lose" i], button:has-text("Cancel")').first();
          await close.click({ timeout: 2000 }).catch(() => {});
        }
      }
    }
  }
  for (const route of PAGES) {
    const bad = problems.filter((p) => p.startsWith(route + ' '));
    if (bad.length) { bad.forEach((p) => console.log('  FAIL  ' + p)); process.exitCode = 1; } else console.log(`  PASS  ${route}: ${perRoute[route] || 0} boxes and popups take clicks and typing`);
  }
  console.log(`width ${WIDTH}: tested ${tested} boxes, problems: ${problems.length}`);
  await browser.close();
})().catch((e) => { console.error('FAILED', e.message); process.exit(1); });
