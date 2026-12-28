/**
 * Finds and repairs product records saved before the December 2026 QA fixes.
 *
 *   node src/seeds/repairProductData.js                                    only shows what it finds
 *   node src/seeds/repairProductData.js --apply                            also clears the made-up country of origin
 *   node src/seeds/repairProductData.js --tenant <slug> --category old=new --apply
 *                                                                          also moves products from an old category
 *                                                                          value to an existing one
 *
 *  1. Country of origin "India": old versions filled it in although no screen asks for it. Cleared for
 *     organizations outside India.
 *  2. Categories: products whose category value no longer exists. Moved only when --category says where.
 *  3. Prices / quantities above the limit: listed only. The right figure is not known, so correct it in the
 *     app (price: Edit Product, quantity: stock adjustment). These products cannot be sold until then.
 *  4. Transfers that are pending or cancelled although stock was taken out (failed shipments of old versions):
 *     listed only. Put the quantity back with a stock adjustment after counting.
 *
 * Uses DATABASE_URL (backend/.env or the environment). Prints the database first; take a backup before --apply.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });
const db = require('../db');
const Product = require('../models/Product');
const Category = require('../models/Category');
const Tenant = require('../models/Tenant');
const Transfer = require('../models/Transfer');
const StockMovement = require('../models/StockMovement');

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const apply = args.includes('--apply');
const LIMIT = 1000000000;

(async () => {
  const slug = option('--tenant');
  const [from, to] = (option('--category') || '').split('=');
  if (option('--category') && (!slug || !from || !to)) throw new Error('Use: --tenant <slug> --category old=new');

  const url = new URL(process.env.DATABASE_URL);
  console.log(`Database: ${url.hostname}${url.pathname}   ${apply ? 'APPLYING CHANGES' : '(report only, add --apply to change)'}`);
  await db.connect(process.env.DATABASE_URL);

  const tenants = await Tenant.find(slug ? { slug } : {}).select('name slug countryCode').lean();
  if (!tenants.length) throw new Error('No organization found');

  for (const t of tenants) {
    const products = await Product.find({ tenant: t._id }).lean();
    const values = new Set((await Category.find({ tenant: t._id }).select('value').lean()).map((c) => c.value));
    const lines = [];

    if ((t.countryCode || 'IN') !== 'IN') {
      const madeUp = products.filter((p) => p.countryOfOrigin === 'India' || p.manufacturer?.country === 'India');
      if (madeUp.length) {
        lines.push(`country of origin "India": ${madeUp.length} product(s)${apply ? ' cleared' : ''}`);
        if (apply) {
          await Product.updateMany({ tenant: t._id, countryOfOrigin: 'India' }, { $unset: { countryOfOrigin: 1 } });
          await Product.updateMany({ tenant: t._id, 'manufacturer.country': 'India' }, { $unset: { 'manufacturer.country': 1 } });
        }
      }
    }

    const orphans = {};
    products.filter((p) => p.category && !values.has(p.category)).forEach((p) => { (orphans[p.category] ||= []).push(p.sku); });
    for (const [value, skus] of Object.entries(orphans)) {
      let done = '';
      if (value === from) {
        if (!values.has(to)) throw new Error(`Category "${to}" does not exist in ${t.slug}`);
        done = apply ? ` -> moved to "${to}"` : ` -> would move to "${to}"`;
        if (apply) await Product.updateMany({ tenant: t._id, category: from }, { category: to });
      }
      lines.push(`category "${value}" does not exist: ${skus.join(', ')}${done}`);
    }

    for (const p of products) {
      const bad = ['unitPrice', 'costPrice', 'quantity', 'reorderLevel'].filter((f) => p[f] > LIMIT);
      if (bad.length) lines.push(`above the limit: ${p.sku} ${p.name}: ${bad.map((f) => `${f} ${p[f]}`).join(', ')}`);
    }

    for (const tr of await Transfer.find({ tenant: t._id, status: { $in: ['pending', 'cancelled'] } }).lean()) {
      const taken = await StockMovement.find({ tenant: t._id, referenceId: tr._id, type: 'transfer' }).lean();
      for (const m of taken) {
        const p = products.find((x) => String(x._id) === String(m.product));
        lines.push(`transfer ${tr.transferNumber} (${tr.status}) took ${m.quantity} of ${p?.sku || m.product} out of ${tr.fromWarehouseName} and never gave it back`);
      }
    }

    if (lines.length) console.log(`\n${t.name} (${t.slug})\n  - ${lines.join('\n  - ')}`);
  }
  console.log('\nDone.');
  await db.disconnect();
})().catch((e) => { console.error('Stopped:', e.message); process.exit(1); });
