// UI sweep: every page at desktop + phone width. Flags sideways overflow, row menus cut off,
// text overflowing its box; saves screenshots for review.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');
const B = require('../lib/env').B;
const OUT = path.join(require('../lib/env').OUT, 'shots', 'ui');
fs.mkdirSync(OUT, { recursive: true });
const PAGES = ['/', '/products', '/products/new', '/raw-materials', '/categories', '/customers', '/vendors', '/warehouses',
  '/purchase-orders', '/purchase-orders/new', '/production', '/invoices', '/invoices/new', '/delivery-challans', '/delivery-challans/new',
  '/pos', '/movements', '/transfers', '/labels', '/expenses', '/payments', '/receipts', '/investments', '/salaries', '/reports',
  '/users', '/settings', '/sub-organizations', '/notifications', '/admin/organizations', '/admin/activity'];

(async () => {
  const browser = await chromium.launch({ executablePath: require('../lib/env').CHROME });
  const issues = [];
  for (const [label, width, height] of [['desktop', 1366, 900], ['phone', 390, 844]]) {
    const p = await (await browser.newContext({ viewport: { width, height } })).newPage();
    p.on('pageerror', (e) => issues.push(`[${label}] page error: ${e.message}`));
    await p.goto(B + '/login', { waitUntil: 'networkidle' });
    await p.fill('#email', 'owner@growinch.test'); await p.fill('#password', 'Super@12345'); await p.keyboard.press('Enter');
    await p.waitForURL((u) => !u.pathname.startsWith('/login')); await p.waitForTimeout(2000); await p.waitForLoadState('networkidle');
    for (const url of PAGES) {
      await p.goto(B + url, { waitUntil: 'networkidle' }).catch(() => {});
      await p.waitForTimeout(700);
      const r = await p.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const out = { sideways: document.documentElement.scrollWidth > vw + 1, wide: [], clipped: [] };
        // elements sticking out of the window (ignoring things inside horizontal scrollers)
        for (const el of document.querySelectorAll('main *')) {
          const b = el.getBoundingClientRect();
          if (!b.width || !b.height) continue;
          let inScroller = false;
          for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
            const cs = getComputedStyle(a);
            if (/(auto|scroll|hidden)/.test(cs.overflowX)) { inScroller = true; break; }
          }
          if (!inScroller && b.right > vw + 2) out.wide.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ').slice(0, 3).join('.')} (${Math.round(b.right)}px)`);
          // text cut inside buttons / badges
          if ((el.tagName === 'BUTTON' || /badge|rounded-full/.test(el.className)) && el.scrollWidth > el.clientWidth + 2 && !/truncate/.test(el.className)) {
            out.clipped.push(`${el.tagName.toLowerCase()} "${el.innerText.trim().slice(0, 30)}"`);
          }
        }
        out.wide = [...new Set(out.wide)].slice(0, 4);
        out.clipped = [...new Set(out.clipped)].slice(0, 4);
        return out;
      });
      if (r.sideways) issues.push(`[${label}] ${url}: page scrolls sideways`);
      r.wide.forEach((w) => issues.push(`[${label}] ${url}: sticks out ${w}`));
      r.clipped.forEach((c) => issues.push(`[${label}] ${url}: text cut in ${c}`));
      // last-row actions menu must be fully visible
      const menus = p.locator('main button[aria-label="Open actions menu"]');
      const n = await menus.count();
      if (n && label === 'desktop') {
        await menus.nth(n - 1).click().catch(() => {});
        await p.waitForTimeout(250);
        const box = await p.locator('[role="menu"]').last().boundingBox().catch(() => null);
        const vh = height;
        if (!box) issues.push(`[${label}] ${url}: actions menu did not open`);
        else if (box.y < 0 || box.y + box.height > vh + 1) issues.push(`[${label}] ${url}: actions menu cut off (${Math.round(box.y)}..${Math.round(box.y + box.height)})`);
        await p.screenshot({ path: path.join(OUT, `${label}${url.replace(/\//g, '_') || '_home'}-menu.png`) });
        await p.keyboard.press('Escape');
      }
      await p.screenshot({ path: path.join(OUT, `${label}${url.replace(/\//g, '_') || '_home'}.png`), fullPage: label === 'phone' });
    }
    await p.context().close();
  }
  for (const label of ['desktop', 'phone']) {
    for (const url of PAGES) {
      const bad = issues.filter((i) => i.startsWith(`[${label}] ${url}:`));
      if (bad.length) bad.forEach((i) => console.log('  FAIL  ' + i));
      else console.log(`  PASS  [${label}] ${url}: fits the screen, nothing cut off`);
    }
  }
  issues.filter((i) => /page error/.test(i)).forEach((i) => console.log('  FAIL  ' + i));
  if (issues.length) process.exitCode = 1;
  console.log(`checked ${PAGES.length} pages x 2 sizes`);
  await browser.close();
})().catch((e) => { console.error('FAILED', e.message.split('\n')[0]); process.exit(1); });
