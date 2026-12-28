// Dashboard and Products: every bug of the QA report of 22 December 2026 (B01 - B20) stays fixed.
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
  for (const [companyName, slug] of [['QA Demo', 'qa-demo'], ['Other Org', 'other-org']]) {
    await call('POST', '/admin/tenants', sa, { companyName, slug, adminName: companyName + ' Admin', adminEmail: `admin@${slug}.test`, adminPassword: PW, countryCode: 'AE', userLimit: 5 });
  }
  const org = (await call('GET', '/admin/tenants', sa)).j.data.find((t) => t.slug === 'qa-demo');
  await call('PUT', `/admin/tenants/${org.id}/modules`, sa, { warehouses: true, labels: true });
  const t = (await call('POST', '/auth/login', null, { email: 'admin@qa-demo.test', password: PW })).j.token;
  const find = async (q) => call('GET', '/products?limit=100&search=' + encodeURIComponent(q), t);

  console.log('== API: search, limits, categories, origin');
  const cat = (await call('POST', '/categories', t, { name: 'QA cat of WATER', value: 'qa_water', type: 'finished_good' })).j.data;
  const bottles = (await call('POST', '/products', t, { name: 'E2E Bottles (glass)', sku: 'E2E-00025', unitPrice: 25.5, quantity: 20, reorderLevel: 5, category: 'qa_water' })).j.data;
  for (let i = 1; i <= 23; i++) await call('POST', '/products', t, { name: 'Filler item ' + i, sku: 'FIL-' + i, unitPrice: 10, quantity: i === 1 ? 5 : 0 });
  for (const c of ['(', '[', '*', '\\', '+', '?']) {
    const r = await find(c);
    ok(r.s === 200 && r.j.total === (c === '(' ? 1 : 0), `search "${c}" is plain text (HTTP ${r.s}, ${r.j.total} found)`);
  }
  ok((await find('.')).j.total === 0, '"." is not a wildcard');
  ok((await find('  bottles ')).j.total === 1, 'spaces around the text are ignored');
  for (const url of ['/invoices', '/customers', '/suppliers', '/payments', '/purchase-orders', '/delivery-challans', '/batches', '/production', '/transfers', '/warehouses', '/expenses', '/investments', '/salaries', '/tenders', '/demo-issues']) {
    const r = await call('GET', url + '?search=(', t);
    ok(r.s === 200, `${url} search "(" (HTTP ${r.s})`);
  }
  for (const f of ['unitPrice', 'costPrice', 'quantity', 'reorderLevel']) {
    const r = await call('POST', '/products', t, { name: 'Huge', unitPrice: 1, [f]: 1e30 });
    ok(r.s === 400 && /cannot exceed/.test(r.j.message), `${f} 1e30 refused: ${r.j.message}`);
  }
  ok((await call('PUT', `/products/${bottles._id}`, t, { unitPrice: 1e30 })).s === 400, 'huge price refused on edit');
  const imp = (await call('POST', '/import/products', t, { rows: [{ name: 'Huge import', sku: 'HUGE-1', unitPrice: 1e30 }] })).j.data;
  ok(imp.created === 0 && imp.failed.length === 1, 'huge price refused on import: ' + imp.failed[0]?.message);
  ok(!bottles.countryOfOrigin && !bottles.manufacturer?.country, 'no made-up country of origin');
  await call('PUT', `/categories/${cat._id}`, t, { name: 'QA cat of WATER', value: 'qa_water_renamed' });
  const moved = await call('GET', '/products?category=qa_water_renamed', t);
  ok(moved.j.total === 1, 'products follow a category whose value changes');

  const browser = await chromium.launch({ executablePath: CHROME });
  const errs = [];
  const open = async (email, pw, width = 1280, height = 800) => {
    const p = await (await browser.newContext({ viewport: { width, height } })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(B + '/login', { waitUntil: 'networkidle' });
    await p.fill('#email', email); await p.fill('#password', pw); await p.keyboard.press('Enter');
    await p.waitForURL((u) => !u.pathname.startsWith('/login')); await p.waitForLoadState('networkidle');
    return p;
  };
  const go = async (p, url) => { await p.goto(B + '/qa-demo' + url, { waitUntil: 'networkidle' }); await p.waitForTimeout(700); };
  const where = (p) => { const u = new URL(p.url()); return u.pathname.replace(/\/$/, '') + u.search; };
  const p = await open('admin@qa-demo.test', PW);

  console.log('== Header search');
  await go(p, '');
  const box = p.locator('header input[aria-label="Search"]');
  await box.click(); await box.pressSequentially('bottles');
  await p.locator('[role="option"]').first().waitFor({ timeout: 5000 }).catch(() => {});
  ok((await p.locator('[role="option"]').allInnerTexts()).some((x) => x.includes('E2E Bottles')), 'typing shows matching products');
  await p.screenshot({ path: path.join(shots, 'qa-header-search.png') });
  await p.keyboard.press('Enter'); await p.waitForTimeout(1000);
  ok(where(p) === '/qa-demo/products?search=bottles' && (await p.locator('tbody tr').count()) === 1, 'Enter opens the filtered product list: ' + where(p));
  ok((await p.inputValue('input[placeholder^="Search products"]')) === 'bottles', 'the list shows the text in its own box');
  await box.click(); await box.pressSequentially('bottles');
  await p.locator('[role="option"]').first().waitFor(); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForTimeout(800);
  ok(where(p) === `/qa-demo/products/${bottles._id}/edit`, 'arrow keys + Enter open a result');

  console.log('== Product list');
  const requests = [];
  p.on('request', (r) => { if (/\/api\/products(\?|$)/.test(r.url())) requests.push(r.url()); });
  await go(p, '/products');
  ok(requests.length === 1, `opening Products asks for the list once (${requests.length})`);
  const filter = p.locator('select[aria-label="Category"]');
  ok((await filter.locator('option').first().innerText()) === 'All Categories', 'filter reads "All Categories"');
  await p.click('button[aria-label="Next page"]'); await p.waitForTimeout(600);
  ok(where(p).endsWith('?page=2') && (await p.locator('tbody tr').count()) === 4, 'page 2 is in the address');
  await p.fill('input[placeholder^="Search products"]', 'bottles '); await p.waitForTimeout(1200);
  ok(where(p).endsWith('/products?search=bottles') && (await p.inputValue('input[placeholder^="Search products"]')) === 'bottles ', 'search goes to page 1 and leaves the typed text alone');
  await go(p, '/products');
  await filter.selectOption('qa_water_renamed'); await p.click('button:has-text("Low Stock")'); await p.waitForTimeout(600);
  await p.reload({ waitUntil: 'networkidle' });
  ok((await filter.inputValue()) === 'qa_water_renamed' && (await p.getAttribute('button:has-text("Low Stock")', 'aria-pressed')) === 'true', 'filters survive a refresh');
  await p.click('button:has-text("Low Stock")'); await p.waitForTimeout(800);
  ok(!where(p).includes('lowStock'), 'switching a filter off removes it from the address');
  const row = p.locator('tbody tr').first();
  const rowText = await row.innerText();
  ok(/AED 25\.50/.test(rowText), 'price has two decimals');
  const badge = row.locator('span', { hasText: 'QA cat of WATER' }).last();
  ok((await badge.innerText()) === 'QA cat of WATER' && (await badge.evaluate((e) => getComputedStyle(e).textTransform)) === 'none', 'category name shown as saved');
  ok((await row.locator('code').boundingBox()).height < 30, 'SKU stays on one line');
  const heads = await p.locator('thead th').evaluateAll((l) => l.map((e) => getComputedStyle(e).fontSize + getComputedStyle(e).color));
  ok(heads.length === 7 && new Set(heads).size === 1, 'all column headings look the same');

  await p.route('**/api/products?*', (r) => r.fulfill({ status: 500, body: '{}' }));
  await p.fill('input[placeholder^="Search products"]', 'x'); await p.waitForTimeout(900);
  ok(await p.getByText('Failed to load products').isVisible() && !(await p.locator('tbody tr').count()), 'a failed request is shown as an error, not as old or empty results');
  await p.unroute('**/api/products?*');
  await p.click('button:has-text("Try again")'); await p.waitForTimeout(600);
  ok(await p.getByText('No products match your filters').isVisible(), '"Try again" loads the list');
  await p.click('a:has-text("Add Product")'); await p.waitForTimeout(500);
  ok(where(p) === '/qa-demo/products/new', 'Add Product in the empty list opens the form');

  console.log('== Details and delete');
  await go(p, '/products?search=bottles');
  await p.click('button[aria-label="Open actions menu"]:visible'); await p.click('text=View Details'); await p.waitForTimeout(400);
  ok((await p.locator('div:has(> span:text-is("Country of Origin")) > span').last().innerText()) === '-', 'country of origin is a dash');
  ok((await p.locator('.fixed.inset-0:has([role="dialog"])').boundingBox()).y === 0, 'the whole background is dimmed');
  await p.screenshot({ path: path.join(shots, 'qa-details.png') });
  await p.keyboard.press('Escape');
  await p.click('button[aria-label="Open actions menu"]:visible'); await p.click('[role="menuitem"]:has-text("Delete")');
  const dlg = p.locator('[role="dialog"]');
  ok(/E2E Bottles \(glass\)[\s\S]*E2E-00025/.test(await dlg.innerText()), 'delete dialog names the product and SKU');
  await dlg.locator('button:has-text("Cancel")').click();
  ok((await find('bottles')).j.total === 1, 'Cancel keeps the product');
  await go(p, '/products?search=Filler item 23');
  await p.click('button[aria-label="Open actions menu"]:visible'); await p.click('[role="menuitem"]:has-text("Delete")');
  await dlg.locator('button:has-text("Delete")').click(); await p.waitForTimeout(900);
  ok((await find('Filler item 23')).j.total === 0 && !(await dlg.count()), 'Delete removes the product');

  console.log('== Product form');
  await go(p, '/products/new');
  await p.click('button[type="submit"]'); await p.waitForTimeout(300);
  ok((await p.locator('#product-name-error').isVisible()) && (await p.locator('#product-unitPrice-error').isVisible()), 'missing name and price are marked');
  ok((await p.evaluate(() => document.activeElement.id)) === 'product-name', 'the first one gets the focus');
  ok((await p.locator('option:text-is("Select Warehouse")').count()) === 1, '"Select Warehouse" is listed once');
  await p.fill('#product-name', 'Huge from the form'); await p.fill('#product-unitPrice', '1e30'); await p.click('button[type="submit"]'); await p.waitForTimeout(500);
  ok((await find('Huge from the form')).j.total === 0, 'price 1e30 cannot be saved');
  await p.locator('a:has-text("Cancel")').click(); await p.waitForTimeout(800);
  ok(where(p) === '/qa-demo/products', 'Cancel returns to the product list');
  ok((await p.evaluate(() => window.scrollY)) === 0, 'the list opens at the top');
  await go(p, '/products/new');
  await p.fill('#product-name', 'New one'); await p.fill('#product-unitPrice', '12'); await p.click('button[type="submit"]');
  await p.waitForURL('**/qa-demo/products'); await p.waitForTimeout(900);
  ok((await p.evaluate(() => window.scrollY)) === 0 && /New one/.test(await p.locator('tbody tr').first().innerText()), 'after saving, the new product is in view');

  await go(p, '/products/new');
  await p.fill('#product-name', 'Zero rated'); await p.fill('#product-unitPrice', '100'); await p.fill('#product-quantity', '5'); await p.fill('#product-reorderLevel', '0');
  await p.locator('select:has(option:text-is("0%"))').selectOption('0'); await p.click('button[type="submit"]');
  await p.waitForURL('**/qa-demo/products'); await p.waitForTimeout(500);
  const zero = (await find('Zero rated')).j.data[0];
  ok(zero.taxRate === 0 && zero.reorderLevel === 0, `0% tax and reorder level 0 are saved as 0 (${zero.taxRate}%, ${zero.reorderLevel})`);
  const dc = await call('POST', '/delivery-challans', t, { challanDate: new Date(), challanType: 'sample', consignee: { name: 'Shop', city: 'Dubai' }, items: [{ product: zero._id, quantity: 1, rate: 100 }] });
  await call('PATCH', `/delivery-challans/${dc.j.data?._id}/dispatch`, t, {});
  const conv = await call('PATCH', `/delivery-challans/${dc.j.data?._id}/convert-to-invoice`, t, {});
  const zi = (await call('GET', '/invoices?limit=1', t)).j.data[0];
  ok(conv.s < 300 && zi?.grandTotal === 100, `a challan with a 0% product is invoiced without tax (HTTP ${dc.s}/${conv.s}, total ${zi?.grandTotal} ${conv.j.message || dc.j.message || ''})`);

  console.log('== Addresses');
  await go(p, '/no-such-page');
  ok(await p.getByText('Page Not Found').isVisible() && await p.locator('aside').isVisible(), 'unknown address: "Page Not Found" inside the app');
  await p.click('a:has-text("Go to Dashboard")'); await p.waitForTimeout(500);
  ok(where(p) === '/qa-demo', 'and a way back to the dashboard');
  await p.goto(B + '/products/new?x=1', { waitUntil: 'networkidle' });
  ok(where(p) === '/qa-demo/products/new?x=1', 'an address without the organization gets it added');
  await p.goto(B + '/salaries', { waitUntil: 'networkidle' });
  ok(where(p) === '/qa-demo/salaries', 'also for Salary payments');

  console.log('== Screen sizes');
  for (const [w, h] of [[1920, 1080], [1440, 900], [1280, 720], [1054, 768], [1024, 768], [768, 1024], [390, 844], [360, 800]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const url of ['', '/products']) {
      await go(p, url);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      const user = await p.locator('button[aria-label^="User menu"]').boundingBox();
      ok(over <= 0 && user.x + user.width <= w, `${w}px ${url || '/dashboard'}: fits, user menu in view`);
      if (url) {
        const cut = await p.evaluate(() => [...document.querySelectorAll('button[aria-label="Open actions menu"]')].filter((e) => e.offsetParent).slice(0, 5)
          .some((e) => { const s = e.closest('.overflow-x-auto'); const r = e.getBoundingClientRect(); return r.right > (s ? s.getBoundingClientRect().right : window.innerWidth) + 1; }));
        ok(!cut && await p.getByText('AED 12.00').locator('visible=true').count() === 1, `${w}px: price and actions visible without swiping`);
      }
      await p.screenshot({ path: path.join(shots, `qa-${w}${url.replace('/', '-') || '-dashboard'}.png`) });
    }
  }
  await p.setViewportSize({ width: 390, height: 844 }); await go(p, '');
  const total = p.locator('p:text-is("6-month total")');
  const [a, b] = [await total.boundingBox(), await total.locator('xpath=preceding-sibling::p').evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().x; })];
  ok(Math.abs(a.x - b) < 1, 'sales total lines up with its label');
  await p.click('header button[aria-label="Search"]'); await p.waitForTimeout(300);
  await p.locator('input[aria-label="Search"]:visible').pressSequentially('bottles');
  await p.locator('[role="option"]').first().waitFor({ timeout: 5000 }).catch(() => {});
  ok(await p.locator('[role="option"]:has-text("E2E Bottles")').isVisible().catch(() => false), 'phone search shows results');
  await p.screenshot({ path: path.join(shots, 'qa-phone-search.png') });
  await p.click('[role="option"]:has-text("E2E Bottles")'); await p.waitForTimeout(800);
  ok(where(p).endsWith('/edit') && !(await p.locator('button[aria-label="Close search"]').count()), 'a result opens and the panel closes');

  console.log('== Arabic');
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.evaluate(() => localStorage.setItem('app_language', 'ar')); await go(p, ''); await p.waitForTimeout(800);
  const line = p.locator('ul[aria-label] li p').first();
  ok(/قطعة/.test(await line.innerText()) && !/pcs/.test(await line.innerText()), 'units are translated: ' + (await line.innerText()));
  ok((await line.locator('bdi').count()) === 2, 'each number is kept with its own word');
  ok(await p.getByText('غير مصنّف').first().isVisible(), '"Uncategorized" is translated');
  await p.screenshot({ path: path.join(shots, 'qa-arabic.png') });

  console.log('== Switching organization (super admin)');
  const s = await open('owner@growinch.test', 'Super@12345');
  await s.waitForTimeout(1500);
  const other = await s.locator('header select option', { hasText: 'Other Org' }).getAttribute('value');
  await s.locator('header select').selectOption(other); await s.waitForTimeout(2500);
  ok(where(s) === '/other-org' && (await s.locator('h1').first().innerText()) === 'Dashboard', 'opens the dashboard of the chosen organization: ' + where(s));

  for (const w of [1024, 1054, 1280]) {
    await s.setViewportSize({ width: w, height: 768 }); await s.waitForTimeout(300);
    const u = await s.locator('button[aria-label^="User menu"]').boundingBox();
    const q = await s.locator('header input[aria-label="Search"]').boundingBox();
    ok((await s.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0 && u.x + u.width <= w && q.width > 80, `${w}px: header with the organization switcher fits (search ${Math.round(q.width)}px)`);
  }

  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join(' | '));
  await browser.close();
})().catch((e) => { console.log('FAILED ' + e.stack); process.exit(1); });
