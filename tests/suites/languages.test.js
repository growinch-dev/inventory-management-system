// Language per country: the menu offers the country's languages, the whole app switches,
// user data (names, numbers) never changes, the app keeps working, English comes back.
const path = require('path');
const { chromium } = require('playwright-core');
const { B, CHROME, OUT } = require('../lib/env');

const ok = (c, m) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1; };
const call = async (method, url, token, body) => {
  const r = await fetch(B + '/api' + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return r.json().catch(() => ({}));
};
// expected words per language (from the dictionaries) and the script each one uses
const LANG = {
  ta: { name: 'தமிழ்', dashboard: 'டாஷ்போர்டு', products: 'பொருட்கள்', script: /[஀-௿]/ },
  hi: { name: 'हिन्दी', script: /[ऀ-ॿ]/ },
  ar: { name: 'العربية', script: /[؀-ۿ]/ },
  si: { name: 'සිංහල', script: /[඀-෿]/ },
  ms: { name: 'Bahasa Melayu', script: /\b(Papan Pemuka|Produk|Pelanggan)\b/ },
  zh: { name: '中文', script: /[一-鿿]/ },
};

(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  const sa = (await call('POST', '/auth/login', null, { email: 'owner@growinch.test', password: 'Super@12345' })).token;
  const org = (await call('GET', '/admin/tenants', sa)).data.find((o) => o.name === 'Click_Test_Co');
  const browser = await chromium.launch({ executablePath: CHROME });
  const p = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(B + '/login', { waitUntil: 'networkidle' });
  await p.fill('#email', 'owner@click.test'); await p.fill('#password', 'Test@12345'); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login')); await p.waitForTimeout(1200);

  const menuLangs = async () => {
    await p.locator('button[aria-label="Language"]').click(); await p.waitForTimeout(300);
    const items = (await p.locator('[translate="no"] button').allInnerTexts()).map((s) => s.trim());
    return items;
  };
  const choose = async (name) => {
    const items = await menuLangs();
    await p.locator('[translate="no"] button', { hasText: name }).first().click();
    await p.waitForTimeout(1200);
    return items;
  };
  const sidebar = async () => (await p.locator('nav[aria-label="Sidebar navigation"], nav').first().innerText());

  console.log('== India: English, Hindi, Tamil');
  const inLangs = await menuLangs(); await p.keyboard.press('Escape');
  ok(inLangs.join('|') === 'English|हिन्दी|தமிழ்', `language menu: ${inLangs.join(', ')}`);

  console.log('== Tamil: the whole app');
  await choose('தமிழ்');
  let side = await sidebar();
  ok(side.includes(LANG.ta.dashboard) && side.includes(LANG.ta.products) && !/\bDashboard\b|\bProducts\b/.test(side), 'menu in Tamil');
  const pages = ['/', '/products', '/products/new', '/customers', '/invoices', '/invoices/new', '/pos', '/purchase-orders', '/production/new', '/reports', '/settings', '/expenses', '/payments'];
  for (const url of pages) {
    await p.goto(B + url, { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
    const text = await p.locator('main').innerText();
    const words = text.split(/\s+/).filter((w) => /^[A-Za-z]{3,}$/.test(w));
    const tamil = (text.match(/[஀-௿]+/g) || []).length;
    // what may stay in English: data (names, SKUs), codes and units
    ok(tamil > 5, `${url}: in Tamil (${tamil} Tamil words; English words left: ${[...new Set(words)].slice(0, 12).join(' ') || 'none'})`);
    if (url === '/products') await p.screenshot({ path: path.join(OUT, 'shots', 'lang-ta-products.png') });
    if (url === '/invoices/new') await p.screenshot({ path: path.join(OUT, 'shots', 'lang-ta-invoice.png') });
  }
  await p.goto(B + '/customers', { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
  ok((await p.locator('main').innerText()).includes('Meenakshi Agencies'), 'customer names are not translated');

  console.log('== Working in Tamil');
  await p.goto(B + '/pos', { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
  const search = p.locator('main input').first();
  await search.fill('20 Litre'); await p.waitForTimeout(500);
  await p.locator('main').locator('text=/20 Litre Water Can/').first().click(); await p.waitForTimeout(500);
  const pos = await p.locator('main').innerText();
  ok(/₹\s?4[0-9]/.test(pos) && pos.includes('செலுத்து'), 'POS adds a product; the Pay button reads "செலுத்து"');
  await p.goto(B + '/products/new', { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
  const ph = await p.locator('main input').first().getAttribute('placeholder');
  ok(/[஀-௿]/.test(ph || ''), `form placeholders translated ("${ph}")`);

  console.log('== Back to English');
  await choose('English');
  side = await sidebar();
  ok(/Dashboard/.test(side) && /Products/.test(side) && !/[஀-௿]/.test(side), 'menu back in English without reloading');
  await p.goto(B + '/products', { waitUntil: 'networkidle' }); await p.waitForTimeout(600);
  ok(!/[஀-௿]/.test(await p.locator('main').innerText()), 'Products page back in English');

  console.log('== Hindi');
  await choose('हिन्दी');
  await p.goto(B + '/invoices', { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
  const hiText = await p.locator('main').innerText();
  ok((hiText.match(/[ऀ-ॿ]+/g) || []).length > 5, 'Sales page in Hindi');
  await choose('English');

  console.log('== Other countries offer their own languages');
  for (const [code, expect, lang] of [['AE', 'English|العربية', 'ar'], ['LK', 'English|සිංහල|தமிழ்', 'si'], ['MY', 'English|Bahasa Melayu|中文|தமிழ்', 'ms'], ['SG', 'English|中文|Bahasa Melayu|தமிழ்', 'zh'], ['DE', 'English', null]]) {
    await call('PUT', `/admin/tenants/${org.id}/country`, sa, { countryCode: code });
    await p.goto(B + '/products', { waitUntil: 'networkidle' }); await p.waitForTimeout(6000);
    await p.goto(B + '/customers', { waitUntil: 'networkidle' }); await p.waitForTimeout(1200);
    const langs = await menuLangs();
    ok(langs.join('|') === expect, `${code}: language menu ${langs.join(', ')}`);
    if (lang) {
      await p.locator('[translate="no"] button', { hasText: LANG[lang].name }).first().click(); await p.waitForTimeout(1500);
      const t = await p.locator('main').innerText();
      ok(LANG[lang].script.test(t), `${code}: page shown in ${LANG[lang].name}`);
      await p.screenshot({ path: path.join(OUT, 'shots', `lang-${lang}.png`) });
      await choose('English');
    } else await p.keyboard.press('Escape');
  }
  // a saved language the new country does not use falls back to English
  await call('PUT', `/admin/tenants/${org.id}/country`, sa, { countryCode: 'IN' });
  await p.goto(B + '/products', { waitUntil: 'networkidle' }); await p.waitForTimeout(6000);
  await choose('தமிழ்');
  await call('PUT', `/admin/tenants/${org.id}/country`, sa, { countryCode: 'AE' });
  await p.goto(B + '/customers', { waitUntil: 'networkidle' }); await p.waitForTimeout(6000);
  await p.goto(B + '/products', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  ok(!/[஀-௿]/.test(await p.locator('main').innerText()), 'Tamil chosen, country changed to UAE: shown in English');
  await call('PUT', `/admin/tenants/${org.id}/country`, sa, { countryCode: 'IN' });

  console.log('  page errors:', errs.length ? errs : 'none');
  if (errs.length) process.exitCode = 1;
  await browser.close();
})().catch((e) => { console.error('FAILED', e.stack.split('\n').slice(0, 3).join(' | ')); process.exit(1); });
