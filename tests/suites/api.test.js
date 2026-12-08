// API end-to-end: create, workflow and list on every module (company admin of the demo company).
const B = require('../lib/env').B + '/api';
let token;
const results = [];
async function call(label, method, url, body) {
  try {
    const r = await fetch(B + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch {}
    const ok = r.ok && j.success !== false;
    results.push({ label, ok });
    console.log(ok ? `  PASS  ${label} (${method} ${url})` : `  FAIL  ${label} (${method} ${url}) -> ${r.status} ${(j.message || j.error || '').toString().slice(0, 150)}`);
    if (!ok) process.exitCode = 1;
    return j.data ?? j;
  } catch (e) { results.push({ label, ok: false }); console.log(`  FAIL  ${label} ${e.message}`); process.exitCode = 1; return {}; }
}
(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  await call('login', 'POST', '/auth/login', { email: 'owner@click.test', password: 'Test@12345' });
  const lg = await fetch(B + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'owner@click.test', password: 'Test@12345' }) }).then((r) => r.json());
  token = lg.token;
  await call('licence status', 'GET', '/license/status');
  const stamp = Date.now().toString().slice(-6);
  const wh1 = (await call('warehouses', 'GET', '/warehouses')).find?.((w) => w.code === 'MAIN') || {};
  const wh2 = await call('warehouse create', 'POST', '/warehouses', { code: 'T' + stamp.slice(-4), name: 'Test Depot ' + stamp, type: 'distribution', address: { city: 'Madurai', state: 'Tamil Nadu' } });
  await call('category', 'POST', '/categories', { name: 'Cat ' + stamp, value: 'cat_' + stamp, type: 'finished_good' });
  const fg = await call('product FG', 'POST', '/products', { sku: 'T-FG-' + stamp, name: 'Test 1L ' + stamp, category: 'packaged_water_1l', productType: 'finished_good', unitPrice: 20, costPrice: 12, quantity: 1000, unit: 'PCS', taxRate: 18, location: { warehouse: wh1.name }, warehouseRef: wh1._id });
  const rm = await call('product RM', 'POST', '/products', { sku: 'T-RM-' + stamp, name: 'Preform ' + stamp, category: 'raw_material_preforms', productType: 'raw_material', unitPrice: 2, costPrice: 2, quantity: 5000, unit: 'PCS' });
  await call('products list', 'GET', '/products');
  await call('product get', 'GET', '/products/' + fg._id);
  await call('stock in', 'POST', `/products/${fg._id}/stock`, { type: 'in', quantity: 10, reason: 'adjustment' });
  await call('supplier', 'POST', '/suppliers', { name: 'Sup ' + stamp, phone: '9000000001' });
  const cust = await call('customer', 'POST', '/customers', { name: 'Cust ' + stamp, phone: '9000000002', customerType: 'retailer', billingAddress: { city: 'Madurai', state: 'Tamil Nadu' } });
  await call('customers list', 'GET', '/customers');
  const po = await call('PO create', 'POST', '/purchase-orders', { customer: cust._id, poDate: new Date(), deliveryWarehouse: wh1._id, items: [{ product: rm._id, quantity: 100, rate: 2, taxRate: 18 }] });
  await call('PO confirm', 'PATCH', `/purchase-orders/${po._id}/confirm`, {});
  await call('PO receive', 'PATCH', `/purchase-orders/${po._id}/receive`, { warehouseId: wh1._id, receivedItems: [{ product: rm._id, quantity: 100 }] });
  const inv = await call('invoice', 'POST', '/invoices', { customer: { name: cust.name, phone: cust.phone }, billingAddress: { city: 'Madurai', state: 'Tamil Nadu' }, items: [{ product: fg._id, quantity: 60, rate: 20 }] });
  await call('invoice confirm', 'PATCH', `/invoices/${inv._id}/confirm`, {});
  await call('invoice dispatch', 'PATCH', `/invoices/${inv._id}/dispatch`, { trackingInfo: { vehicleNumber: 'TN59' } });
  await call('invoice deliver', 'PATCH', `/invoices/${inv._id}/deliver`, {});
  await call('payment', 'POST', '/payments', { referenceType: 'invoice', referenceId: inv._id, amount: 500, paymentMethod: 'upi', paymentDate: new Date(), paymentType: 'received', party: { type: 'customer', id: cust._id, name: cust.name } });
  await call('challan from invoice', 'POST', `/delivery-challans/from-invoice/${inv._id}`, { challanType: 'non_returnable' });
  const dc = await call('challan', 'POST', '/delivery-challans', { challanDate: new Date(), challanType: 'sample', consignee: { name: 'Shop', city: 'Madurai' }, items: [{ product: fg._id, quantity: 2 }] });
  await call('challan dispatch', 'PATCH', `/delivery-challans/${dc._id}/dispatch`, { transportDetails: { vehicleNumber: 'TN59' } });
  const tr = await call('transfer', 'POST', '/transfers', { fromWarehouse: wh1._id, toWarehouse: wh2._id, items: [{ product: fg._id, quantity: 5 }], reason: 'restock' });
  await call('transfer ship', 'PUT', `/transfers/${tr._id}/ship`, {});
  await call('transfer receive', 'PUT', `/transfers/${tr._id}/receive`, { receivedItems: [{ product: fg._id, receivedQuantity: 5 }] });
  await call('production', 'POST', '/production', { product: fg._id, shift: 'morning', plannedQuantity: 100, producedQuantity: 98, rejectedQuantity: 1, materialsConsumed: [{ material: rm._id, quantityUsed: 98 }] });
  await call('batch', 'POST', '/batches', { product: fg._id, batchNumber: 'B' + stamp, expiryDate: new Date(Date.now() + 90 * 864e5), initialQuantity: 97, warehouse: wh1._id });
  const demo = await call('samples & trials', 'POST', '/demo-issues', { hospital: { name: cust.name }, customer: cust._id, issueDate: new Date(), expectedReturnDate: new Date(Date.now() + 7 * 864e5), items: [{ product: fg._id, quantity: 2 }], purpose: 'trial' });
  await call('samples issue', 'PATCH', `/demo-issues/${demo._id}/issue`, {});
  await call('tender', 'POST', '/tenders', { title: 'Water supply ' + stamp, organization: { name: 'Collectorate', type: 'government' }, submissionDeadline: new Date(Date.now() + 9 * 864e5), items: [{ product: fg._id, quantity: 100, unitPrice: 18 }], category: 'packaged_water' });
  await call('expense', 'POST', '/expenses', { expenseDate: new Date(), category: 'electricity', description: 'EB', amount: 1000, vendor: 'TNEB', paymentMode: 'upi' });
  await call('investment', 'POST', '/investments', { date: new Date(), investorName: 'Owner', amount: 10000 });
  await call('salary', 'POST', '/salaries', { date: new Date(), employeeName: 'Kumar', month: '2026-11', amount: 15000 });
  await call('import customers', 'POST', '/import/customers', { rows: [{ __row: 2, name: 'Imported ' + stamp, customerType: 'Distributor', city: 'Madurai' }] });
  await call('import products', 'POST', '/import/products', { rows: [{ __row: 2, name: 'Imp ' + stamp, sku: 'IMP-' + stamp, category: 'Packaged Water 500ml', unitPrice: 140, quantity: 10 }] });
  for (const p of ['/invoices', '/payments', '/purchase-orders', '/delivery-challans', '/transfers', '/production', '/batches', '/batches/expiry/alerts', '/demo-issues', '/tenders', '/expenses', '/investments', '/salaries', '/movements', '/notifications', '/dashboard/stats', '/dashboard/inventory-value', '/roles', '/users', '/tenant', '/subscriptions/current', '/reports/sales', '/reports/purchases', '/reports/payments', '/reports/tenders', '/reports/inventory', '/reports/movements', '/reports/expiry', '/reports/profit-loss', '/payments/outstanding'])
    await call('GET ' + p, 'GET', p);
  const f = results.filter((r) => !r.ok);
  console.log(`\n${results.length - f.length}/${results.length} API checks passed`);
})().catch((e) => { console.error('FAILED', e.message); process.exit(1); });
