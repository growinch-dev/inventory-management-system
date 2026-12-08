// Invoice form: product search shows the price, adding a product fills its price and totals.
const { chromium } = require('playwright-core');
const B = require('../lib/env').B;
const ok = (c, m) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1; };
(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  const browser = await chromium.launch({ executablePath: require('../lib/env').CHROME });
  const p = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(B + '/login', { waitUntil: 'networkidle' });
  await p.fill('#email', 'owner@click.test'); await p.fill('#password', 'Test@12345'); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login')); await p.waitForTimeout(1200);

  await p.goto(B + '/invoices/new', { waitUntil: 'networkidle' }); await p.waitForTimeout(600);
  await p.fill('input[placeholder="Search products..."]', 'Water');
  await p.waitForTimeout(600);
  const drop = await p.locator('text=/SKU: DEMO-FG-20L/').first().innerText();
  ok(/₹\s?35\b/.test(drop), `search shows price: "${drop.trim()}"`);
  await p.locator('text=/SKU: DEMO-FG-20L/').first().click();
  await p.waitForTimeout(400);
  const main = await p.locator('main').innerText();
  const priceBox = await p.locator('main input[type="number"]').evaluateAll((els) => els.map((e) => e.value));
  ok(priceBox.includes('35'), `added item price filled: inputs ${priceBox.join(', ')}`);
  ok(/Subtotal\s*₹\s?35/.test(main), 'subtotal ₹35');
  await p.screenshot({ path: require('path').join(require('../lib/env').OUT, 'shots', 'invoice-pick.png') });

  for (const [url, ph, label] of [['/pos', 'Search products by name or SKU...', 'POS'], ['/delivery-challans/new', null, 'Delivery challan']]) {
    await p.goto(B + url, { waitUntil: 'networkidle' }); await p.waitForTimeout(600);
    const inp = ph ? p.locator(`input[placeholder="${ph}"]`) : p.locator('main input[placeholder*="roduct"]').first();
    await inp.fill('Water'); await p.waitForTimeout(700);
    const t = await p.locator('main').innerText();
    ok(/₹\s?35\b/.test(t), `${label} search shows ₹35`);
  }
  // A person's click: press, hold ~0.4 s, release (the search box loses focus in between).
  const humanClick = async (pg, loc) => {
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    const box = await loc.boundingBox();
    if (!box) throw new Error('item not visible');
    await pg.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await pg.mouse.down(); await pg.waitForTimeout(400); await pg.mouse.up();
    await pg.waitForTimeout(500);
  };
  const addTests = async (pg, who) => {
    console.log(`== Adding products with a normal (slow) click - ${who}`);
    try {
      await pg.goto(B + '/pos', { waitUntil: 'networkidle' }); await pg.waitForTimeout(600);
      await pg.fill('input[placeholder="Search products by name or SKU..."]', '20 Litre'); await pg.waitForTimeout(500);
      await humanClick(pg, pg.locator('main').locator('text=/20 Litre Water Can/').first());
      let cart = await pg.locator('main').innerText();
      ok(!/Cart is empty/.test(cart) && /Pay ₹\s?4[0-9]/.test(cart), `POS: product added to the cart (${(cart.match(/Pay ₹[\d,.]+/) || ['no Pay'])[0]})`);
      await pg.fill('input[placeholder="Search products by name or SKU..."]', '20 Litre'); await pg.waitForTimeout(500);
      await humanClick(pg, pg.locator('main').locator('text=/20 Litre Water Can/').first());
      cart = await pg.locator('main').innerText();
      ok(/Pay ₹\s?8[0-9]/.test(cart), `POS: second click makes quantity 2 (${(cart.match(/Pay ₹[\d,.]+/) || [''])[0]})`);
      // Cash opens the payment window: amount received, then Complete Sale
      await pg.locator('main button', { hasText: /^\s*Cash\s*$/ }).first().click();
      const dlg = pg.locator('[role="dialog"]').last();
      await dlg.locator('input[type="number"]').first().fill('100');
      const [resp] = await Promise.all([
        pg.waitForResponse((r) => r.url().includes('/api/invoices/pos-sale'), { timeout: 15000 }).catch(() => null),
        dlg.locator('button', { hasText: 'Complete Sale' }).click(),
      ]);
      await pg.waitForTimeout(800);
      ok(resp && resp.status() === 201, `POS: Pay completes the sale (HTTP ${resp && resp.status()})`);
      await pg.keyboard.press('Escape').catch(() => {});

      await pg.goto(B + '/invoices/new', { waitUntil: 'networkidle' }); await pg.waitForTimeout(600);
      await pg.fill('input[placeholder="Search customers..."]', 'Meenakshi'); await pg.waitForTimeout(500);
      await humanClick(pg, pg.locator('main').locator('text=Meenakshi Agencies').first());
      await pg.fill('input[placeholder="Search products..."]', '20 Litre'); await pg.waitForTimeout(500);
      await humanClick(pg, pg.locator('text=/SKU: .*20L/').first());
      const inv = await pg.locator('main').innerText();
      ok(/No items added yet/.test(inv) === false && /Subtotal\s*₹\s?35/.test(inv), 'Sales: product added to the invoice (subtotal ₹35)');
      ok((await pg.locator('input[placeholder="Search customers..."]').inputValue()).includes('Meenakshi') || /Meenakshi Agencies/.test(inv), 'Sales: customer picked with a normal click');

      await pg.goto(B + '/delivery-challans/new', { waitUntil: 'networkidle' }); await pg.waitForTimeout(600);
      await pg.fill('input[placeholder="Search and add products..."]', '20 Litre'); await pg.waitForTimeout(500);
      await humanClick(pg, pg.locator('main').locator('text=/20 Litre Water Can/').first());
      const dc = await pg.locator('main table').allInnerTexts().catch(() => []);
      ok(dc.join(' ').includes('20 Litre Water Can'), 'Delivery challan: product added');
    } catch (e) { ok(false, `${who}: ${e.message.split('\n')[0]}`); }
  };
  await addTests(p, 'company admin');

  // GrowInch super admin "Viewing" the company
  const sa = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  sa.on('pageerror', (e) => errs.push(e.message));
  await sa.goto(B + '/login', { waitUntil: 'networkidle' });
  await sa.fill('#email', 'owner@growinch.test'); await sa.fill('#password', 'Super@12345'); await sa.keyboard.press('Enter');
  await sa.waitForURL((u) => !u.pathname.startsWith('/login')); await sa.waitForTimeout(1200);
  await sa.goto(B + '/admin/organizations', { waitUntil: 'networkidle' }); await sa.waitForTimeout(600);
  await sa.locator('xpath=//h3[normalize-space()="Click_Test_Co"]/ancestor::div[.//button[contains(normalize-space(),"View")]][1]//button[contains(normalize-space(),"View")]').first().click();
  await sa.waitForTimeout(1500);
  await addTests(sa, 'super admin viewing the company');

  console.log('  page errors:', errs.length ? errs : 'none');
  if (errs.length) process.exitCode = 1;
  await browser.close();
})().catch((e) => { console.error('FAILED', e.message.split('\n')[0]); process.exit(1); });
