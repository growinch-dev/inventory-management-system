// Every module, step by step, checking what it changes: stock quantities, statuses, money and reports
// (company admin of the demo company). One section per module.
const { B } = require('../lib/env');

let T;
const call = async (method, url, body, token = T) => {
  const h = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = 'Bearer ' + token;
  const r = await fetch(B + '/api' + url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  return { s: r.status, j, d: j.data };
};
const ok = (c, m) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) process.exitCode = 1; };
const section = (s) => console.log('== ' + s);
const near = (a, b) => Math.abs(Number(a) - Number(b)) < 0.01;
const list = (r) => (Array.isArray(r.d) ? r.d : r.d?.items || r.d?.docs || []);

(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  T = (await call('POST', '/auth/login', { email: 'owner@click.test', password: 'Test@12345' }, null)).j.token;
  ok(!!T, 'company admin signs in');
  const qty = async (id) => (await call('GET', `/products/${id}`)).d?.quantity;
  const stamp = Date.now().toString().slice(-5);

  section('Categories');
  const cat = await call('POST', '/categories', { name: 'Soda ' + stamp, value: 'soda_' + stamp, type: 'finished_good' });
  ok(cat.s === 201, 'add a category');
  ok(list(await call('GET', '/categories')).some((c) => c.name === 'Soda ' + stamp), 'it is listed');
  ok((await call('POST', '/categories', { name: 'Soda ' + stamp, value: 'soda_' + stamp, type: 'finished_good' })).s >= 400, 'the same category twice is refused');

  section('Products');
  const fg = await call('POST', '/products', { name: 'Lime Soda ' + stamp, unitPrice: 40, costPrice: 25, quantity: 100, reorderLevel: 10 });
  ok(fg.s === 201 && /^LIM-\d{5}$/.test(fg.d.sku) && !fg.d.barcode && !fg.d.qrCode, `add a product with only name and price: SKU ${fg.d?.sku}, no barcode, no QR`);
  ok(fg.d.taxRate === 18, `usual tax rate filled in: ${fg.d.taxRate}%`);
  const FG = fg.d._id;
  const rm = (await call('POST', '/products', { name: 'Glass Bottle ' + stamp, productType: 'raw_material', unitPrice: 5, costPrice: 5, quantity: 1000 })).d;
  const RM = rm._id;
  ok(rm.productType === 'raw_material', 'add a raw material');
  ok((await call('POST', '/products', { name: 'Copy', sku: fg.d.sku, unitPrice: 1 })).s >= 400, 'a SKU used already is refused');
  ok((await call('POST', '/products', { name: 'No price' })).s >= 400, 'a product without a price is refused');
  ok((await call('PUT', `/products/${FG}`, { unitPrice: 45 })).d?.unitPrice === 45, 'edit the price');
  ok(list(await call('GET', `/products?search=Lime Soda ${stamp}`)).length === 1, 'search finds it by name');

  section('Stock adjustments and movements');
  await call('POST', `/products/${FG}/stock`, { type: 'in', quantity: 20, reason: 'adjustment' });
  ok(await qty(FG) === 120, 'stock in 20: 100 -> 120');
  await call('POST', `/products/${FG}/stock`, { type: 'out', quantity: 5, reason: 'damage' });
  ok(await qty(FG) === 115, 'stock out 5 (damage): 120 -> 115');
  ok((await call('POST', `/products/${FG}/stock`, { type: 'out', quantity: 999, reason: 'damage' })).s === 400 && await qty(FG) === 115, 'taking out more than in stock is refused');
  const mv = list(await call('GET', `/products/${FG}/movements`));
  ok(mv.length >= 2, `product history shows the changes (${mv.length} movements)`);

  section('Customers and vendors');
  const cust = await call('POST', '/customers', { name: 'Kavin Stores ' + stamp, phone: '9000011111', customerType: 'retailer', billingAddress: { city: 'Madurai', state: 'Tamil Nadu' } });
  ok(cust.s === 201, 'add a customer');
  const CUST = cust.d;
  const sup = await call('POST', '/customers', { name: 'Bottle Co ' + stamp, phone: '9000022222', customerType: 'distributor' });
  ok(sup.s === 201, 'add a vendor (the Vendors screen saves to the same list as customers)');
  ok((await call('PUT', `/customers/${CUST._id}`, { phone: '9000011112' })).d?.phone === '9000011112', 'edit a customer');

  section('Warehouses');
  const whs = list(await call('GET', '/warehouses'));
  ok(whs.length >= 2, `warehouses listed: ${whs.map((w) => w.name).join(', ')}`);
  const W1 = whs[0];
  const W2 = whs[1];

  section('Purchases');
  const po = await call('POST', '/purchase-orders', { customer: sup.d._id, poDate: new Date(), deliveryWarehouse: W1._id, items: [{ product: RM, quantity: 200, rate: 5, taxRate: 18 }] });
  ok(po.s === 201 && po.d.status === 'draft', `create a purchase order (${po.d?.poNumber}, draft)`);
  ok(near(po.d.grandTotal, 1180), `PO total 200 x 5 + 18% = ${po.d.grandTotal}`);
  ok(await qty(RM) === 1000, 'a draft PO does not change stock');
  await call('PATCH', `/purchase-orders/${po.d._id}/confirm`, {});
  const part = await call('PATCH', `/purchase-orders/${po.d._id}/receive`, { warehouseId: W1._id, receivedItems: [{ product: RM, quantity: 80 }] });
  ok(part.d?.status === 'partial' && await qty(RM) === 1080, `receive 80 of 200: status ${part.d?.status}, stock 1000 -> 1080`);
  const full = await call('PATCH', `/purchase-orders/${po.d._id}/receive`, { warehouseId: W1._id, receivedItems: [{ product: RM, quantity: 120 }] });
  ok(full.d?.status === 'received' && await qty(RM) === 1200, `receive the other 120: status ${full.d?.status}, stock 1200`);

  section('Production');
  const pr = await call('POST', '/production', { product: FG, shift: 'morning', plannedQuantity: 50, producedQuantity: 50, rejectedQuantity: 2, materialsConsumed: [{ material: RM, quantityUsed: 50 }] });
  ok(pr.s === 201 && pr.d.goodQuantity === 48, `record production: 50 made, 2 rejected, ${pr.d?.goodQuantity} good`);
  ok(await qty(FG) === 163, `finished stock 115 + 48 = ${await qty(FG)}`);
  ok(await qty(RM) === 1150, `raw material used 50: 1200 -> ${await qty(RM)}`);
  const big = await call('POST', '/production', { product: FG, producedQuantity: 10, materialsConsumed: [{ material: RM, quantityUsed: 99999 }] });
  ok(big.s === 400 && await qty(FG) === 163 && await qty(RM) === 1150, `not enough raw material is refused and nothing changes (${big.j.message})`);
  ok(list(await call('GET', `/products/${FG}/movements`)).some((m) => m.reason === 'production'), 'production shows in the stock movements');

  section('Sales invoices');
  const inv = await call('POST', '/invoices', { customerId: CUST._id, items: [{ product: FG, quantity: 10, rate: 45 }], status: 'sent' });
  ok(inv.s === 201 && inv.d.customer?.name === CUST.name && inv.d.status === 'confirmed', `invoice from a saved customer, sent: ${inv.d?.invoiceNumber} (${inv.d?.status})`);
  ok(near(inv.d.grandTotal, 531) && /Rupees/.test(inv.d.amountInWords), `total 10 x 45 + 18% = ${inv.d.grandTotal}, "${inv.d.amountInWords}"`);
  ok(near(inv.d.taxBreakdown.cgst.amount, 40.5) && near(inv.d.taxBreakdown.sgst.amount, 40.5), 'India: CGST 9% + SGST 9%');
  const igst = await call('POST', '/invoices', { customerId: CUST._id, taxType: 'igst', items: [{ product: FG, quantity: 1, rate: 45 }] });
  ok(near(igst.d.taxBreakdown.igst.amount, 8.1) && igst.d.taxBreakdown.cgst.amount === 0, 'other state: IGST 18%');
  ok(await qty(FG) === 163, 'confirming does not take stock yet');
  const ed = await call('PUT', `/invoices/${igst.d._id}`, { items: [{ product: FG, quantity: 2, unitPrice: 50 }], taxType: 'igst' });
  ok(ed.s === 200 && near(ed.d.grandTotal, 118), `edit a draft: 2 x 50 + 18% = ${ed.d?.grandTotal} (recalculated)`);
  ok((await call('POST', '/invoices', { customerId: CUST._id, items: [{ product: FG, quantity: 9999, rate: 45 }], status: 'sent' })).s === 400, 'sending an invoice for more than the stock is refused');
  const dis = await call('PATCH', `/invoices/${inv.d._id}/dispatch`, { trackingInfo: { vehicleNumber: 'TN59' } });
  ok(dis.d?.status === 'dispatched' && await qty(FG) === 153, `dispatch: stock 163 -> ${await qty(FG)}`);
  ok((await call('PUT', `/invoices/${inv.d._id}`, { items: [{ product: FG, quantity: 1, rate: 1 }] })).s === 400, 'a dispatched invoice cannot be edited');
  await call('PATCH', `/invoices/${inv.d._id}/deliver`, {});
  ok((await call('GET', `/invoices/${inv.d._id}`)).d.status === 'delivered', 'deliver');

  section('Payments');
  const p1 = await call('POST', '/payments', { referenceType: 'invoice', referenceId: inv.d._id, amount: 300, paymentMethod: 'upi', paymentDate: new Date(), paymentType: 'received', party: { type: 'customer', id: CUST._id, name: CUST.name } });
  ok(p1.s === 201, 'record part payment 300');
  const due = list(await call('GET', '/payments/outstanding')).find((o) => String(o._id || o.invoiceId || o.invoice?._id) === String(inv.d._id) || o.invoiceNumber === inv.d.invoiceNumber);
  ok(due && near(due.balance, 231), `outstanding dues show balance ${due?.balance}`);
  ok((await call('POST', '/payments', { referenceType: 'invoice', referenceId: inv.d._id, amount: 500, paymentMethod: 'cash', paymentDate: new Date(), paymentType: 'received', party: { type: 'customer', id: CUST._id, name: CUST.name } })).s === 400, 'paying more than the balance is refused');
  await call('POST', '/payments', { referenceType: 'invoice', referenceId: inv.d._id, amount: 231, paymentMethod: 'cash', paymentDate: new Date(), paymentType: 'received', party: { type: 'customer', id: CUST._id, name: CUST.name } });
  ok((await call('GET', `/invoices/${inv.d._id}`)).d.status === 'paid', 'paying the rest marks the invoice paid');
  ok(await qty(FG) === 153, 'payment does not take stock again');
  const pay2 = await call('POST', '/invoices', { customerId: CUST._id, items: [{ product: FG, quantity: 3, rate: 45 }], status: 'sent' });
  await call('PATCH', `/invoices/${pay2.d._id}/status`, { status: 'paid' });
  ok(await qty(FG) === 150, 'marking a confirmed invoice paid takes its stock (153 -> 150)');

  section('POS / quick sale');
  const pos = await call('POST', '/invoices/pos-sale', { items: [{ product: FG, quantity: 4 }], customer: { name: 'Walk-in' }, paymentMethod: 'cash', discountType: 'percentage', discountValue: 10 });
  ok(pos.s === 201 && pos.d.status === 'paid', `POS sale: invoice ${pos.d?.invoiceNumber} paid at once`);
  ok(await qty(FG) === 146, 'POS takes the stock: 150 -> 146');
  ok(near(pos.d.grandTotal, 4 * 45 * 0.9 * 1.18), `POS total: 4 x 45, 10% off, then 18% tax = ${pos.d.grandTotal}`);
  ok((await call('POST', '/invoices/pos-sale', { items: [{ product: FG, quantity: 99999 }], customer: { name: 'Walk-in' }, paymentMethod: 'cash' })).s === 400 && await qty(FG) === 146, 'POS for more than the stock is refused, nothing changes');

  section('Delivery challans');
  const dc = await call('POST', '/delivery-challans', { challanDate: new Date(), challanType: 'returnable', customer: CUST._id, consignee: { name: CUST.name, city: 'Madurai' }, items: [{ product: FG, quantity: 6 }] });
  ok(dc.s === 201, `create a returnable challan ${dc.d?.challanNumber}`);
  ok(await qty(FG) === 146, 'a saved challan does not take stock yet');
  await call('PATCH', `/delivery-challans/${dc.d._id}/dispatch`, { transportDetails: { vehicleNumber: 'TN59' } });
  ok(await qty(FG) === 140, 'dispatch takes 6 out: 146 -> 140');
  const ret = await call('PATCH', `/delivery-challans/${dc.d._id}/return`, { returnedItems: [{ product: FG, quantityReturned: 4, condition: 'good' }] });
  ok(ret.s === 200 && await qty(FG) === 144, `4 come back in good condition: 140 -> ${await qty(FG)}`);
  ok((await call('PATCH', `/delivery-challans/${dc.d._id}/return`, { returnedItems: [{ product: FG, quantityReturned: 5, condition: 'good' }] })).s === 400, 'returning more than sent is refused');

  section('Transfers');
  const before = await qty(FG);
  const tr = await call('POST', '/transfers', { fromWarehouse: W1._id, toWarehouse: W2._id, items: [{ product: FG, quantity: 5 }], reason: 'restock' });
  ok(tr.s === 201, `create a transfer ${tr.d?.transferNumber || ''} ${W1.name} -> ${W2.name}`);
  await call('PUT', `/transfers/${tr.d._id}/ship`, {});
  const got = await call('PUT', `/transfers/${tr.d._id}/receive`, { receivedItems: [{ product: FG, receivedQuantity: 5 }] });
  ok(got.s === 200 && /completed|received/.test(got.d?.status), `ship and receive: status ${got.d?.status}`);
  ok(await qty(FG) === before, `total stock unchanged by a transfer (${before} -> ${await qty(FG)})`);

  section('Samples and trials');
  const demo = await call('POST', '/demo-issues', { hospital: { name: CUST.name }, customer: CUST._id, issueDate: new Date(), expectedReturnDate: new Date(Date.now() + 7 * 864e5), items: [{ product: FG, quantity: 2 }], purpose: 'trial' });
  ok(demo.s === 201, 'record a sample issue');
  const q0 = await qty(FG);
  await call('PATCH', `/demo-issues/${demo.d._id}/issue`, {});
  ok(await qty(FG) === q0 - 2, `issue it: stock ${q0} -> ${await qty(FG)}`);
  const di = (await call('GET', `/demo-issues/${demo.d._id}`)).d;
  await call('PATCH', `/demo-issues/${demo.d._id}/return`, { items: [{ itemId: di.items[0]._id, returnedQuantity: 2, condition: 'good' }] });
  ok(await qty(FG) === q0, `returned in good condition: stock back to ${await qty(FG)}`);

  section('Batches and expiry');
  const bt = await call('POST', '/batches', { product: FG, batchNumber: 'B' + stamp, expiryDate: new Date(Date.now() + 10 * 864e5), initialQuantity: 30, warehouse: W1._id });
  ok(bt.s === 201, 'add a batch expiring in 10 days');
  const alerts = await call('GET', '/batches/expiry/alerts');
  ok(alerts.s === 200 && JSON.stringify(alerts.j).includes('B' + stamp), 'it shows in the expiry alerts');

  section('Tenders');
  const td = await call('POST', '/tenders', { title: 'Water supply ' + stamp, organization: { name: 'Collectorate', type: 'government' }, submissionDeadline: new Date(Date.now() + 9 * 864e5), items: [{ product: FG, quantity: 100, unitPrice: 40 }], category: 'packaged_water' });
  ok(td.s === 201, 'record a tender');
  ok(list(await call('GET', '/tenders')).some((x) => x._id === td.d._id), 'it is listed');

  section('Accounts');
  const today = new Date();
  ok((await call('POST', '/expenses', { expenseDate: today, category: 'electricity', description: 'Power bill', vendor: 'TNEB', amount: 1000, totalAmount: 1000, paymentMode: 'cash' })).s === 201, 'add an expense of 1,000');
  ok((await call('POST', '/investments', { date: today, investorName: 'Owner', amount: 50000, type: 'capital' })).s === 201, 'add an investment of 50,000');
  ok((await call('POST', '/salaries', { date: today, employeeName: 'Kumar', month: today.toISOString().slice(0, 7), amount: 2000 })).s === 201, 'add a salary payment of 2,000');
  const pl = (await call('GET', '/reports/profit-loss?range=month')).d?.summary;
  ok(pl && pl.expenses >= 1000 && pl.salaries >= 2000, `profit & loss counts expenses ${pl?.expenses} and salaries ${pl?.salaries}`);
  ok(pl && near(pl.netSales, pl.revenue - pl.tax) && near(pl.netProfit, pl.grossProfit - pl.expenses - pl.salaries), `net profit = gross profit - expenses - salaries = ${pl?.netProfit}`);

  section('Reports and dashboard');
  const sr = (await call('GET', '/reports/sales?range=month')).d;
  ok(sr && sr.summary.totalSales > 0 && sr.summary.totalInvoices > 0, `sales report: ${sr?.summary.totalInvoices} invoices, total ${sr?.summary.totalSales}`);
  for (const r of ['purchases', 'payments', 'inventory', 'movements', 'expiry', 'tenders']) ok((await call('GET', `/reports/${r}?range=month`)).s === 200, `${r} report opens`);
  const st = (await call('GET', '/dashboard/stats')).d;
  ok(st && JSON.stringify(st).length > 20, 'dashboard figures load');
  await call('PUT', `/products/${FG}`, { reorderLevel: 9999 });
  ok(list(await call('GET', '/products/low-stock')).some((p) => p._id === FG), 'a product under its reorder level is in the low-stock list');

  section('Users and access');
  const u = await call('POST', '/users', { name: 'Siva ' + stamp, email: `siva${stamp}@click.test`, password: 'Test@12345', role: 'staff' });
  ok(u.s === 201, 'admin adds a staff login');
  const st2 = (await call('POST', '/auth/login', { email: `siva${stamp}@click.test`, password: 'Test@12345' }, null)).j.token;
  ok(!!st2, 'staff signs in');
  ok((await call('GET', '/users', null, st2)).s === 403, 'staff cannot open Users');
  ok((await call('DELETE', `/expenses/${list(await call('GET', '/expenses'))[0]?._id}`, null, st2)).s === 403, 'staff cannot delete an expense');
  ok((await call('DELETE', `/users/${u.d._id || u.d.id}`)).s === 200, 'admin deletes the login');
  ok(!(await call('POST', '/auth/login', { email: `siva${stamp}@click.test`, password: 'Test@12345' }, null)).j.token, 'deleted login cannot sign in');

  section('Import');
  const im = await call('POST', '/import/products', { rows: [{ __row: 2, name: 'Imported Water ' + stamp, sku: 'IMP-' + stamp, unitPrice: 12, quantity: 7 }] });
  ok(im.s === 200 || im.s === 201, 'import a product row');
  ok(list(await call('GET', `/products?search=Imported Water ${stamp}`)).some((p) => p.quantity === 7), 'imported product is there with its stock');

  section('Deleting');
  const tmp = (await call('POST', '/products', { name: 'Temp ' + stamp, unitPrice: 1 })).d;
  ok((await call('DELETE', `/products/${tmp._id}`)).s === 200, 'delete a product');
  ok(!list(await call('GET', `/products?search=Temp ${stamp}`)).length, 'it is gone from the product list (kept hidden so old invoices still show it)');
})().catch((e) => { console.error('FAILED', e.stack.split('\n').slice(0, 3).join(' | ')); process.exit(1); });
