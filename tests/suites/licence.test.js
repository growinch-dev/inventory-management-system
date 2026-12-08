// Organization licences (GI2) end to end, with LICENSE_REQUIRED=true.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require('playwright-core');
const B = require('../lib/env').B;
const shots = path.join(require('../lib/env').OUT, 'shots');
const PRIV = require('../lib/env').testLicencePrivateKey();
const b64url = (s) => Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
// same format as the GrowInch License Generator
const makeKey = (prefix, details) => {
  const body = `${prefix}.${b64url(JSON.stringify(details))}`;
  return `${body}.${b64url(crypto.sign(null, Buffer.from(body), PRIV))}`;
};
const lic = (orgId, extra = {}) => makeKey('GI2', { v: 2, id: 'LIC-TEST-' + Math.random().toString(16).slice(2, 8), customer: 'Test Customer', orgId, issued: new Date().toISOString(), expires: null, maxUsers: 0, plan: 'enterprise', ...extra });
const call = async (method, url, token, body, tenantId) => {
  const h = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = 'Bearer ' + token;
  if (tenantId) h['X-Tenant-Id'] = tenantId;
  const r = await fetch(B + '/api' + url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => ({})) };
};
const login = async (e, p) => (await call('POST', '/auth/login', null, { email: e, password: p })).j.token;
const ok = (c, m) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1; };

(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  const sa = await login('owner@growinch.test', 'Super@12345');
  for (const [n, e] of [['Alpha Traders', 'admin@alpha.test'], ['Beta Foods', 'admin@beta.test']]) {
    await call('POST', '/admin/tenants', sa, { companyName: n, adminName: n + ' Admin', adminEmail: e, adminPassword: 'Test@12345', userLimit: 10 });
  }
  const tenants = (await call('GET', '/admin/tenants', sa)).j.data;
  const A = tenants.find((t) => t.name === 'Alpha Traders');
  const Bt = tenants.find((t) => t.name === 'Beta Foods');
  console.log('== Without a licence');
  ok(A.licence && !A.licence.active && /^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/.test(A.licence.orgId) && A.licence.orgId !== Bt.licence.orgId, `each organization has its own Organization ID (Alpha ${A.licence.orgId}, Beta ${Bt.licence.orgId})`);
  const ad = await login('admin@alpha.test', 'Test@12345');
  ok(!!ad, 'admin can still sign in');
  const blocked = await call('GET', '/products', ad);
  ok(blocked.s === 403 && blocked.j.code === 'LICENSE_REQUIRED' && blocked.j.orgId === A.licence.orgId, 'app data blocked: LICENSE_REQUIRED with the Organization ID');
  const st = await call('GET', '/license/status', ad);
  ok(st.s === 200 && st.j.data.orgId === A.licence.orgId && st.j.data.canActivate, 'licence page data: Organization ID, admin may activate');
  ok((await call('GET', '/products', sa, null, A.id)).s === 200, 'GrowInch super admin is never blocked');

  console.log('== Wrong keys are refused');
  const wrong = await call('POST', '/license/activate', ad, { key: lic(Bt.licence.orgId) });
  ok(wrong.s === 400 && /another organization/.test(wrong.j.message), 'Beta\'s key in Alpha -> ' + wrong.j.message);
  const old = await call('POST', '/license/activate', ad, { key: makeKey('GI1', { v: 1, id: 'X', customer: 'x', machineId: 'ANY' }) });
  ok(old.s === 400 && /old computer licence/.test(old.j.message), 'old machine key (GI1) -> ' + old.j.message);
  const exp = await call('POST', '/license/activate', ad, { key: lic(A.licence.orgId, { expires: new Date(Date.now() - 86400000).toISOString() }) });
  ok(exp.s === 400 && /expired/.test(exp.j.message), 'expired key -> ' + exp.j.message);
  const k = lic(A.licence.orgId);
  const forged = k.slice(0, k.lastIndexOf('.')) + '.' + 'A'.repeat(86);
  ok((await call('POST', '/license/activate', ad, { key: forged })).s === 400, 'forged signature refused');

  console.log('== Activate for Alpha (2 users)');
  const act = await call('POST', '/license/activate', ad, { key: lic(A.licence.orgId, { customer: 'Alpha Traders', maxUsers: 2, expires: new Date(Date.now() + 365 * 86400000).toISOString() }) });
  ok(act.s === 200 && act.j.data.active, 'admin activates: ' + act.j.message);
  ok((await call('GET', '/products', ad)).s === 200, 'Alpha now works');
  ok((await call('GET', '/products', await login('admin@beta.test', 'Test@12345'))).s === 403, 'Beta still blocked (independent)');
  const u1 = await call('POST', '/users', ad, { name: 'S1', email: 's1@alpha.test', password: 'Test@12345', role: 'staff' });
  const u2 = await call('POST', '/users', ad, { name: 'S2', email: 's2@alpha.test', password: 'Test@12345', role: 'staff' });
  ok(u1.s === 201 && u2.s === 403 && u2.j.code === 'LICENSE_USERS', 'licence for 2 users: 2nd login ok, 3rd refused -> ' + u2.j.message);
  const st1 = await login('s1@alpha.test', 'Test@12345');
  ok((await call('POST', '/license/activate', st1, { key: lic(A.licence.orgId) })).s === 403, 'staff cannot activate a licence');

  console.log('== Sub-organization uses the main licence');
  await call('PUT', `/admin/tenants/${A.id}/sub-org-limit`, sa, { limit: 1 });
  const sub = await call('POST', '/tenant/organizations', ad, { name: 'Alpha Unit 2' });
  ok((await call('GET', '/products', ad, null, sub.j.data.id)).s === 200, 'Alpha admin works inside "Alpha Unit 2" with Alpha\'s licence');
  const subSt = await call('GET', '/license/status', ad, null, sub.j.data.id);
  ok(subSt.j.data.orgId === A.licence.orgId, 'sub-organization shows the main company\'s Organization ID');

  console.log('== Super admin activates Beta from Organizations');
  const sb = await call('POST', `/admin/tenants/${Bt.id}/license`, sa, { key: lic(Bt.licence.orgId, { customer: 'Beta Foods' }) });
  ok(sb.s === 200, 'super admin activates Beta: ' + sb.j.message);
  ok((await call('GET', '/products', await login('admin@beta.test', 'Test@12345'))).s === 200, 'Beta now works');
  await call('DELETE', `/admin/tenants/${Bt.id}/license`, sa);
  ok((await call('GET', '/products', await login('admin@beta.test', 'Test@12345'))).s === 403, 'licence removed -> Beta blocked again');

  // UI: unlicensed admin lands on the Licence page and activates there
  const browser = await chromium.launch({ executablePath: require('../lib/env').CHROME });
  const p = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(B + '/login', { waitUntil: 'networkidle' });
  await p.fill('#email', 'admin@beta.test'); await p.fill('#password', 'Test@12345'); await p.keyboard.press('Enter');
  await p.waitForURL((u) => u.pathname === '/license', { timeout: 20000 }).catch(() => {});
  await p.waitForLoadState('networkidle'); await p.waitForTimeout(800);
  ok(new URL(p.url()).pathname === '/license', 'unlicensed admin is sent to the Licence page');
  ok((await p.inputValue('#org-id')) === Bt.licence.orgId, 'Licence page shows Organization ID ' + Bt.licence.orgId);
  await p.screenshot({ path: path.join(shots, 'licence-page.png') });
  await p.fill('#license-key', lic(Bt.licence.orgId, { customer: 'Beta Foods', maxUsers: 5 }));
  await p.click('button:has-text("Activate licence")');
  await p.waitForSelector('text=Licensed to', { timeout: 10000 }).catch(() => {});
  await p.click('button:has-text("Continue")');
  await p.waitForURL((u) => u.pathname === '/', { timeout: 10000 }).catch(() => {});
  await p.waitForLoadState('networkidle');
  ok(new URL(p.url()).pathname === '/' && (await p.locator('aside').first().innerText()).includes('Beta Foods'), 'after activating, Continue opens the app');
  const s2 = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  await s2.goto(B + '/login', { waitUntil: 'networkidle' });
  await s2.fill('#email', 'owner@growinch.test'); await s2.fill('#password', 'Super@12345'); await s2.keyboard.press('Enter');
  await s2.waitForURL((u) => !u.pathname.startsWith('/login')); await s2.waitForTimeout(1500);
  await s2.goto(B + '/admin/organizations', { waitUntil: 'networkidle' }); await s2.waitForTimeout(800);
  await s2.screenshot({ path: path.join(shots, 'org-licence-cards.png'), fullPage: true });
  console.log('  page errors:', errs.length ? errs : 'none');
  await browser.close();
})().catch((e) => { console.error('FAILED', e.stack.split('\n').slice(0, 3).join(' | ')); process.exit(1); });
