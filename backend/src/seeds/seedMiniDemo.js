/**
 * Small demo data set: 2 records in every module for ONE organization.
 *
 * Usage (from backend/):
 *   SEED_TENANT_NAME="OM MURUGA GROUPS" node src/seeds/seedMiniDemo.js
 *   SEED_TENANT_NAME="OM MURUGA GROUPS" SEED_PREFIX=OMG node src/seeds/seedMiniDemo.js
 *
 * Safe to re-run: everything is identifiable by the SKU prefix (e.g. OMG-),
 * the demo email domain, warehouse codes, and links to those demo products /
 * customers, and is removed before re-inserting. Nothing visible is tagged and
 * the organization's own data and company profile are never changed.
 */
const dns = require('dns');
const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

if (process.env.DNS_SERVERS) {
  dns.setServers(process.env.DNS_SERVERS.split(',').map((s) => s.trim()));
}

const Tenant = require('../models/Tenant');
const User = require('../models/User');
const Warehouse = require('../models/Warehouse');
const Category = require('../models/Category');
const Product = require('../models/Product');
const Supplier = require('../models/Supplier');
const Customer = require('../models/Customer');
const PurchaseOrder = require('../models/PurchaseOrder');
const Production = require('../models/Production');
const Batch = require('../models/Batch');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const DeliveryChallan = require('../models/DeliveryChallan');
const DemoIssue = require('../models/DemoIssue');
const Tender = require('../models/Tender');
const Transfer = require('../models/Transfer');
const StockMovement = require('../models/StockMovement');
const Investment = require('../models/Investment');
const SalaryPayment = require('../models/SalaryPayment');
const Expense = require('../models/Expense');
const Notification = require('../models/Notification');
const numberToWords = require('../utils/numberToWords');

const TENANT_NAME = process.env.SEED_TENANT_NAME;
const PREFIX = (process.env.SEED_PREFIX || 'OMG').toUpperCase();
const SKU = `${PREFIX}-`;
const MAIL = `@${PREFIX.toLowerCase()}-demo.example`;
const WH_CODES = [`${PREFIX}MN`, `${PREFIX}DP`];

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (d, h = 10) => { const x = new Date(Date.now() - d * DAY); x.setHours(h, 0, 0, 0); return x; };
const daysAhead = (d) => new Date(Date.now() + d * DAY);
const round2 = (n) => Math.round(n * 100) / 100;
const addr = (street, city, pincode) => ({ street, city, state: 'Tamil Nadu', pincode, country: 'India' });
const slug = (s) => s.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '');

const INVESTMENT_REFS = [`${PREFIX} capital – initial`, `${PREFIX} working capital loan`];
const STAFF = [['Senthil Kumar', 'Plant Supervisor', 24000], ['Anitha R', 'Accounts Assistant', 18000]];
const EXPENSES = [
  [20, 'electricity', 'Electricity bill – plant', 28400, 'TANGEDCO', 'online', `${PREFIX}-EB-01`],
  [8, 'transport', 'Diesel for delivery van', 9600, 'Indian Oil Bunk', 'upi', `${PREFIX}-FUEL-01`],
];

async function clean(tenant) {
  const productIds = (await Product.find({ tenant, sku: { $regex: `^${SKU}` } }, '_id')).map((p) => p._id);
  const demoCustomers = await Customer.find({ tenant, email: { $regex: `${MAIL}$` } }, '_id name');
  const customerIds = demoCustomers.map((c) => c._id);
  await Promise.all([
    Invoice.deleteMany({ tenant, 'customer.email': { $regex: `${MAIL}$` } }),
    Payment.deleteMany({ tenant, 'party.email': { $regex: `${MAIL}$` } }),
    PurchaseOrder.deleteMany({ tenant, customer: { $in: customerIds } }),
    DeliveryChallan.deleteMany({ tenant, 'items.product': { $in: productIds } }),
    DemoIssue.deleteMany({ tenant, customer: { $in: customerIds } }),
    Tender.deleteMany({ tenant, 'organization.contactEmail': `tenders${MAIL}` }),
    Transfer.deleteMany({ tenant, 'items.product': { $in: productIds } }),
    Production.deleteMany({ tenant, product: { $in: productIds } }),
    Batch.deleteMany({ tenant, product: { $in: productIds } }),
    StockMovement.deleteMany({ tenant, product: { $in: productIds } }),
    Investment.deleteMany({ tenant, reference: { $in: INVESTMENT_REFS } }),
    SalaryPayment.deleteMany({ tenant, employeeName: { $in: STAFF.map((s) => s[0]) } }),
    Expense.deleteMany({ tenant, billNumber: { $in: EXPENSES.map((e) => e[6]) } }),
    Notification.deleteMany({ tenant, 'metadata.demoSeed': PREFIX }),
    Supplier.deleteMany({ tenant, email: { $regex: `${MAIL}$` } }),
  ]);
  await Customer.deleteMany({ tenant, _id: { $in: customerIds } });
  await Product.deleteMany({ tenant, _id: { $in: productIds } });
  await Warehouse.deleteMany({ tenant, code: { $in: WH_CODES } });
}

async function seed() {
  if (!TENANT_NAME) throw new Error('Set SEED_TENANT_NAME to the organization name');
  await mongoose.connect(process.env.MONGODB_URI);
  const tenantDoc = await Tenant.findOne({ name: TENANT_NAME });
  if (!tenantDoc) throw new Error(`Organization "${TENANT_NAME}" not found`);
  const tenant = tenantDoc._id;
  const owner = (tenantDoc.owner && (await User.findById(tenantDoc.owner))) || (await User.findOne({ tenant }).sort({ isOwner: -1 }));
  if (!owner) throw new Error('No user found for this organization');
  const by = owner._id;
  console.log(`Seeding "${tenantDoc.name}" as ${owner.email}`);

  // Stray global unique indexes would block reusing category values / production numbers.
  for (const [model, name] of [[Category, 'value_1'], [Production, 'productionNumber_1']]) {
    const idx = await model.collection.indexes().catch(() => []);
    if (idx.some((i) => i.name === name)) await model.collection.dropIndex(name);
  }
  await clean(tenant);

  // ---- Warehouses (2)
  const [whMain, whDepot] = await Warehouse.create([
    { code: WH_CODES[0], name: 'Main Plant', type: 'main', isDefault: true, address: addr('Industrial Estate', 'Madurai', '625020'),
      contactPerson: { name: STAFF[0][0], phone: '9876500101' }, capacity: { maxItems: 20000 },
      zones: [{ code: 'RM', name: 'Raw Material Store' }, { code: 'FG', name: 'Finished Goods' }] },
    { code: WH_CODES[1], name: 'City Depot', type: 'distribution', address: addr('Bypass Road', 'Madurai', '625016'),
      contactPerson: { name: 'Ravi K', phone: '9876500102' }, capacity: { maxItems: 6000 } },
  ].map((w) => ({ ...w, tenant, createdBy: by })));

  // ---- Categories
  const cats = [
    ['Packaged Water 1 Litre', 'packaged_water_1l', 'finished_good'],
    ['Water Can 20 Litre', 'watercan_20l', 'finished_good'],
    ['PET Preforms', 'raw_material_preforms', 'raw_material'],
    ['Caps & Closures', 'raw_material_caps', 'raw_material'],
  ];
  for (const [name, value, type] of cats) {
    await Category.updateOne({ tenant, value }, { $setOnInsert: { tenant, value, name, type, isActive: true } }, { upsert: true });
  }

  // ---- Products: 2 finished goods + 2 raw materials (opening stock; ledger below adjusts it)
  const prodDefs = [
    { k: 'FG1', sku: 'FG-1L', name: `${tenantDoc.name} Drinking Water 1 Litre (Case of 12)`, category: 'packaged_water_1l', type: 'finished_good', unit: 'CARTON', price: 115, cost: 78, open: 300, reorder: 100, size: 1000 },
    { k: 'FG2', sku: 'FG-20L', name: `${tenantDoc.name} 20 Litre Water Can`, category: 'watercan_20l', type: 'finished_good', unit: 'PCS', price: 35, cost: 18, open: 200, reorder: 80, size: 20000 },
    { k: 'RM1', sku: 'RM-PF28', name: 'PET Preform 28g (1 Litre)', category: 'raw_material_preforms', type: 'raw_material', unit: 'PCS', price: 2.6, cost: 2.6, open: 6000, reorder: 5000 },
    { k: 'RM2', sku: 'RM-CAP', name: 'Bottle Cap 28mm (Blue)', category: 'raw_material_caps', type: 'raw_material', unit: 'PCS', price: 0.32, cost: 0.32, open: 12000, reorder: 8000 },
  ];
  const P = {};
  for (const d of prodDefs) {
    P[d.k] = await Product.create({
      tenant, createdBy: by, sku: SKU + d.sku, name: d.name, category: d.category, productType: d.type, unit: d.unit,
      unitPrice: d.price, costPrice: d.cost, quantity: d.open, reorderLevel: d.reorder, taxRate: 18,
      hsnCode: d.type === 'finished_good' ? '22011010' : undefined, brand: d.type === 'finished_good' ? tenantDoc.name : undefined,
      bottleSize: d.size ? { size: d.size, unit: 'ml' } : undefined,
      location: { warehouse: whMain.name, zone: d.type === 'finished_good' ? 'FG' : 'RM' }, warehouseRef: whMain._id,
    });
  }
  const stock = Object.fromEntries(prodDefs.map((d) => [d.k, d.open]));
  const moves = [];
  const move = (k, date, delta, extra) => {
    const prev = stock[k];
    stock[k] = round2(prev + delta);
    moves.push({ tenant, product: P[k]._id, quantity: Math.abs(delta) || extra.qty || 0, previousQuantity: prev, newQuantity: stock[k],
      warehouse: whMain.name, warehouseRef: whMain._id, performedBy: by, createdAt: date, updatedAt: date, ...extra, qty: undefined });
  };
  for (const d of prodDefs) move(d.k, daysAgo(30, 8), 0, { type: 'in', reason: 'initial', referenceType: 'manual', notes: 'Opening stock', qty: d.open, previousQuantity: 0 });
  moves.forEach((m, i) => { m.previousQuantity = 0; m.newQuantity = prodDefs[i].open; m.quantity = prodDefs[i].open; });

  // ---- Suppliers (2)
  const suppliers = await Supplier.create([
    { name: 'Sri Lakshmi Preforms', contactPerson: 'Murali', city: 'Coimbatore', pin: '641021' },
    { name: 'Tamil Caps & Closures', contactPerson: 'Prakash', city: 'Chennai', pin: '600058' },
  ].map((s, i) => ({ tenant, createdBy: by, name: s.name, contactPerson: s.contactPerson, email: `${slug(s.name)}${MAIL}`,
    phone: `98765${String(10200 + i).padStart(5, '0')}`, address: addr('Industrial Area', s.city, s.pin), paymentTerms: 'Net 30', rating: 4,
    notes: 'Raw material supplier.' })));

  // ---- Customers (2) + Vendors (2; the Vendors page and POs use the customer list)
  const custDefs = [
    { name: 'Meenakshi Agencies', type: 'distributor', city: 'Madurai', pin: '625001', credit: 200000 },
    { name: 'Hotel Temple View', type: 'hotel_restaurant', city: 'Madurai', pin: '625001', credit: 50000 },
    { name: 'Sri Lakshmi Preforms (Vendor)', type: 'corporate', city: 'Coimbatore', pin: '641021', credit: 0, notes: 'Vendor (raw material supplier).' },
    { name: 'Tamil Caps & Closures (Vendor)', type: 'corporate', city: 'Chennai', pin: '600058', credit: 0, notes: 'Vendor (raw material supplier).' },
  ];
  const custs = await Customer.create(custDefs.map((c, i) => ({
    tenant, createdBy: by, name: c.name, customerType: c.type, creditLimit: c.credit, email: `${slug(c.name)}${MAIL}`,
    phone: `94430${String(52000 + i * 11).padStart(5, '0')}`, billingAddress: addr('Main Road', c.city, c.pin), shippingAddress: addr('Main Road', c.city, c.pin),
    notes: c.notes, isActive: true,
  })));
  const [cust1, cust2, vend1, vend2] = custs;

  // ---- Purchase orders (2): one received, one confirmed
  const pos = [];
  for (const [vendor, k, q, rate, d, status] of [[vend1, 'RM1', 10000, 2.6, 18, 'received'], [vend2, 'RM2', 20000, 0.32, 4, 'confirmed']]) {
    const received = status === 'received';
    const po = await PurchaseOrder.create({
      tenant, createdBy: by, poDate: daysAgo(d), expectedDeliveryDate: daysAgo(d - 4), customer: vendor._id, customerName: vendor.name,
      customerEmail: vendor.email, customerPhone: vendor.phone, deliveryWarehouse: whMain._id,
      items: [{ product: P[k]._id, productName: P[k].name, sku: P[k].sku, unit: P[k].unit, quantity: q, rate, taxRate: 18, receivedQuantity: received ? q : 0 }],
      status, receiptStatus: received ? 'complete' : 'pending', stockAdded: received, receivedAt: received ? daysAgo(d - 3) : undefined,
      receivedBy: received ? by : undefined, confirmedBy: by, confirmedAt: daysAgo(d), paymentStatus: received ? 'paid' : 'pending', paymentMethod: 'bank_transfer',
    });
    if (received) {
      po.paidAmount = po.grandTotal; await po.save();
      move(k, daysAgo(d - 3), q, { type: 'in', reason: 'purchase', reference: po.poNumber, referenceType: 'purchase_order', referenceId: po._id, referenceModel: 'PurchaseOrder', notes: `Received from ${vendor.name}` });
    }
    pos.push(po);
  }

  // ---- Production (2) + batches (2)
  const prods = [];
  for (const [k, d, planned, produced, rejected, mats] of [
    ['FG1', 12, 400, 395, 5, [['RM1', 12], ['RM2', 12]]],
    ['FG2', 5, 300, 298, 2, [['RM2', 1]]],
  ]) {
    const date = daysAgo(d, 7);
    const batchNumber = `${PREFIX}-${P[k].sku.split('-').pop()}-${date.toISOString().slice(2, 10).replace(/-/g, '')}`;
    const used = mats.map(([m, per]) => ({ material: P[m]._id, quantityUsed: per * produced, unit: P[m].unit, cost: round2(per * produced * P[m].costPrice) }));
    const pr = await Production.create({
      tenant, createdBy: by, supervisor: by, productionDate: date, shift: 'morning', product: P[k]._id, batchNumber,
      plannedQuantity: planned, producedQuantity: produced, rejectedQuantity: rejected, status: 'completed', qualityStatus: 'passed',
      materialsConsumed: used, manufacturingDate: date, expiryDate: new Date(date.getTime() + (k === 'FG2' ? 30 : 180) * DAY), warehouse: whMain._id,
      productionCost: { materialCost: round2(used.reduce((s, u) => s + u.cost, 0)), laborCost: produced * 2, overheadCost: produced, totalCost: 0 },
    });
    prods.push(pr);
    mats.forEach(([m, per]) => move(m, date, -per * produced, { type: 'out', reason: 'production', reference: pr.productionNumber, referenceType: 'production', referenceId: pr._id, referenceModel: 'Production', notes: `Consumed for ${batchNumber}` }));
    move(k, new Date(date.getTime() + 8 * 3600 * 1000), produced - rejected, { type: 'in', reason: 'production', reference: pr.productionNumber, referenceType: 'production', referenceId: pr._id, referenceModel: 'Production', notes: `Produced batch ${batchNumber}` });
    await new Batch({
      tenant, createdBy: by, product: P[k]._id, productName: P[k].name, productSku: P[k].sku, batchNumber, manufacturingDate: date,
      expiryDate: new Date(date.getTime() + (k === 'FG2' ? 30 : 180) * DAY), initialQuantity: produced - rejected, currentQuantity: produced - rejected,
      costPerUnit: P[k].costPrice, warehouse: whMain._id, warehouseName: whMain.name, qualityCheck: { passed: true, checkedBy: by, checkedAt: date },
    }).save();
  }

  // ---- Invoices (2) + payments (2)
  const invoices = [];
  for (const [c, items, d, status, paidFrac, method] of [
    [cust1, [['FG1', 120], ['FG2', 80]], 9, 'paid', 1, 'upi'],
    [cust2, [['FG2', 40]], 3, 'delivered', 0.5, 'cash'],
  ]) {
    const date = daysAgo(d, 11);
    const lines = items.map(([k, q]) => {
      const taxable = round2(q * P[k].unitPrice); const tax = round2(taxable * 0.18);
      return { product: P[k]._id, productName: P[k].name, sku: P[k].sku, hsnCode: P[k].hsnCode, quantity: q, unit: P[k].unit, rate: P[k].unitPrice, taxRate: 18, taxableAmount: taxable, taxAmount: tax, totalAmount: round2(taxable + tax) };
    });
    const subtotal = round2(lines.reduce((s, l) => s + l.taxableAmount, 0));
    const totalTax = round2(lines.reduce((s, l) => s + l.taxAmount, 0));
    const grandTotal = round2(subtotal + totalTax);
    const inv = await Invoice.create({
      tenant, createdBy: by, invoiceDate: date, dueDate: new Date(date.getTime() + 15 * DAY),
      customer: { name: c.name, email: c.email, phone: c.phone }, billingAddress: c.billingAddress, shippingAddress: c.shippingAddress,
      items: lines, subtotal, totalTax, grandTotal, amountInWords: numberToWords(grandTotal),
      taxBreakdown: { cgst: { rate: 9, amount: round2(totalTax / 2) }, sgst: { rate: 9, amount: round2(totalTax / 2) }, igst: { rate: 0, amount: 0 } },
      status, dispatchStatus: 'delivered', dispatchedAt: date, deliveredAt: new Date(date.getTime() + DAY), stockDeducted: true, stockDeductedAt: date,
      paymentMethod: method, notes: 'Thank you for your business.',
    });
    invoices.push(inv);
    lines.forEach((l) => move(prodDefs.find((p) => SKU + p.sku === l.sku).k, date, -l.quantity, { type: 'out', reason: 'sale', reference: inv.invoiceNumber, referenceType: 'invoice', referenceId: inv._id, referenceModel: 'Invoice', notes: `Sold to ${c.name}` }));
    const paid = round2(grandTotal * paidFrac);
    await Payment.create({
      tenant, createdBy: by, referenceType: 'invoice', referenceId: inv._id, referenceModel: 'Invoice', referenceNumber: inv.invoiceNumber,
      party: { type: 'customer', id: c._id, model: 'Customer', name: c.name, email: c.email, phone: c.phone },
      paymentType: 'received', paymentDate: new Date(date.getTime() + 2 * DAY), amount: paid, paymentMethod: method, status: 'completed',
      invoiceAmount: grandTotal, balanceAfterPayment: round2(grandTotal - paid),
    });
    if (paidFrac < 1) await Customer.updateOne({ _id: c._id }, { $set: { outstandingBalance: round2(grandTotal - paid) } });
  }

  // ---- Delivery challans (2)
  for (const [c, k, q, type, d, status] of [[cust1, 'FG2', 30, 'returnable', 6, 'delivered'], [cust2, 'FG1', 2, 'sample', 2, 'dispatched']]) {
    const date = daysAgo(d, 12);
    const ch = await DeliveryChallan.create({
      tenant, createdBy: by, preparedBy: by, challanDate: date, challanType: type,
      consignee: { name: c.name, address: c.billingAddress.street, city: c.billingAddress.city, state: 'Tamil Nadu', pincode: c.billingAddress.pincode, phone: c.phone },
      items: [{ product: P[k]._id, productName: P[k].name, sku: P[k].sku, quantity: q, unit: P[k].unit, rate: P[k].unitPrice, amount: q * P[k].unitPrice }],
      totalQuantity: q, totalValue: q * P[k].unitPrice, transportMode: 'road', transportDetails: { vehicleNumber: 'TN 59 AB 1234', driverName: 'Kumar' },
      dispatchDate: date, expectedReturnDate: type === 'returnable' ? daysAhead(7) : undefined, status,
      returnStatus: type === 'returnable' ? 'pending' : 'not_applicable', stockDeducted: true, stockDeductedAt: date,
      purpose: type === 'returnable' ? '20L cans for event – to be returned' : 'Free samples for new outlet',
    });
    move(k, date, -q, { type: 'out', reason: type === 'sample' ? 'demo' : 'adjustment', reference: ch.challanNumber, referenceType: 'delivery_challan', referenceId: ch._id, referenceModel: 'DeliveryChallan', notes: `Challan to ${c.name}` });
  }

  // ---- Demo issues / trials (2)
  for (const [c, k, q, d, ret] of [[cust2, 'FG2', 5, 10, 3], [cust1, 'FG1', 3, 2, -5]]) {
    const di = await DemoIssue.create({
      tenant, createdBy: by, issuedBy: by, customer: c._id, hospital: { name: c.name, city: c.billingAddress.city, state: 'Tamil Nadu' },
      contactPerson: { name: 'Manager', phone: c.phone }, issueDate: daysAgo(d), expectedReturnDate: daysAgo(ret),
      items: [{ product: P[k]._id, quantity: q }], purpose: 'trial', purposeDescription: 'Free trial before regular supply', status: 'issued', conversionStatus: 'interested',
    });
    move(k, daysAgo(d), -q, { type: 'out', reason: 'demo', reference: di.issueNumber, referenceType: 'demo_issue', referenceId: di._id, referenceModel: 'DemoIssue', notes: `Trial to ${c.name}` });
  }

  // ---- Tenders (2)
  for (const [title, org, deadline, status, q, price] of [
    ['Supply of 20L drinking water cans to District Collectorate', 'District Collectorate, Madurai', 7, 'submitted', 3000, 32],
    ['Packaged drinking water for Corporation events', 'Madurai Corporation', 15, 'draft', 800, 105],
  ]) {
    await Tender.create({
      tenant, createdBy: by, title, organization: { name: org, type: 'government', contactEmail: `tenders${MAIL}` },
      submissionDeadline: daysAhead(deadline), estimatedValue: q * price * 1.1, quotedValue: status === 'draft' ? undefined : q * price,
      emd: { required: true, amount: Math.round(q * price * 0.02), type: 'dd', status: status === 'draft' ? 'pending' : 'submitted' },
      items: [{ product: P[q > 1000 ? 'FG2' : 'FG1']._id, description: title, quantity: q, unitPrice: price, totalPrice: q * price, pendingQuantity: q }],
      status, priority: 'medium', category: 'consumables',
    });
  }

  // ---- Transfers (2)
  for (const [k, q, d, status] of [['FG1', 40, 7, 'completed'], ['FG2', 30, 1, 'pending']]) {
    const date = daysAgo(d, 9);
    const tr = await Transfer.create({
      tenant, requestedBy: by, fromWarehouse: whMain._id, fromWarehouseName: whMain.name, toWarehouse: whDepot._id, toWarehouseName: whDepot.name,
      items: [{ product: P[k]._id, productName: P[k].name, sku: P[k].sku, quantity: q, receivedQuantity: status === 'completed' ? q : 0 }],
      status, reason: 'restock', requestedDate: date, shippedDate: status === 'completed' ? date : undefined, receivedDate: status === 'completed' ? new Date(date.getTime() + DAY) : undefined,
    });
    if (status === 'completed') move(k, date, 0, { type: 'transfer', qty: q, reason: 'transfer', reference: tr.transferNumber, referenceType: 'transfer', referenceId: tr._id, referenceModel: 'Transfer', fromWarehouse: whMain._id, fromWarehouseName: whMain.name, toWarehouse: whDepot._id, toWarehouseName: whDepot.name, notes: `${whMain.name} → ${whDepot.name}` });
  }

  // ---- Final stock = opening + movements; write movements in date order
  for (const d of prodDefs) await Product.updateOne({ _id: P[d.k]._id }, { $set: { quantity: stock[d.k] } });
  moves.sort((a, b) => a.createdAt - b.createdAt);
  // recompute running balances in date order so the ledger reads correctly
  const run = {};
  for (const m of moves) {
    const k = String(m.product);
    if (m.reason === 'initial') { run[k] = m.newQuantity; continue; }
    const delta = m.type === 'in' ? m.quantity : m.type === 'out' ? -m.quantity : 0;
    m.previousQuantity = run[k]; run[k] = round2(run[k] + delta); m.newQuantity = run[k];
    delete m.qty;
  }
  moves.forEach((m) => delete m.qty);
  await StockMovement.insertMany(moves, { timestamps: false });

  // ---- Accounts: investments, salaries, expenses (2 each)
  await Investment.create([
    { date: daysAgo(120), investorName: 'Promoter Capital', type: 'capital', amount: 1000000, mode: 'bank_transfer', reference: INVESTMENT_REFS[0] },
    { date: daysAgo(60), investorName: 'Bank Loan', type: 'loan', amount: 500000, mode: 'bank_transfer', reference: INVESTMENT_REFS[1] },
  ].map((i) => ({ ...i, tenant, createdBy: by })));
  await SalaryPayment.create(STAFF.map(([employeeName, designation, amount]) => ({
    tenant, createdBy: by, date: daysAgo(26), employeeName, designation, month: '2026-10', amount, mode: 'bank_transfer', reference: 'Salary 2026-10',
  })));
  for (const [d, category, description, amount, vendor, paymentMode, billNumber] of EXPENSES) {
    await Expense.create({ tenant, createdBy: by, expenseDate: daysAgo(d), category, description, amount, totalAmount: amount, vendor, paymentMode, paymentStatus: 'paid', paidAmount: amount, billNumber });
  }

  // ---- Notifications (2)
  await Notification.create([
    { type: 'low_stock', priority: 'high', title: 'Low stock: Bottle caps', message: `${P.RM2.name} is at ${stock.RM2} pcs (reorder level ${P.RM2.reorderLevel}). PO already confirmed.`, referenceType: 'product', referenceId: P.RM2._id, referenceLink: '/raw-materials' },
    { type: 'tender_deadline', priority: 'medium', title: 'Tender submission in 7 days', message: 'Supply of 20L drinking water cans to District Collectorate', referenceType: 'tender', referenceLink: '/tenders' },
  ].map((n) => ({ ...n, tenant, user: by, metadata: { demoSeed: PREFIX } })));

  // Keep plan usage counters in line
  const [pc, cc, sc, wc] = await Promise.all([Product.countDocuments({ tenant }), Customer.countDocuments({ tenant }), Supplier.countDocuments({ tenant }), Warehouse.countDocuments({ tenant })]);
  await Tenant.updateOne({ _id: tenant }, { $set: { 'usage.productsCount': pc, 'usage.customersCount': cc, 'usage.suppliersCount': sc, 'usage.warehousesCount': wc } });

  console.log('Closing stock:', Object.fromEntries(prodDefs.map((d) => [d.sku, stock[d.k]])));
  console.log(`✅ Done: 2 records in each module for "${tenantDoc.name}" (${moves.length} stock movements)`);
}

seed()
  .then(() => mongoose.disconnect())
  .then(() => process.exit(0))
  .catch(async (err) => { console.error('❌ Seeding failed:', err); await mongoose.disconnect().catch(() => {}); process.exit(1); });
