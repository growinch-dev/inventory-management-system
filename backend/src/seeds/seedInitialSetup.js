/**
 * GrowInch first-time database setup ("DB feed") for a client installation.
 *
 *  1. Creates every collection (table) and its indexes.
 *  2. Creates the client's company and its admin login (full plan, no limits).
 *  3. Adds default categories and a "Main Warehouse".
 *  4. Optionally creates the GrowInch super admin login.
 *
 * Run by windows\INSTALL-GROWINCH.bat, or by hand (from backend\):
 *   set ENV_FILE=.env.laptop
 *   set COMPANY_NAME=SBR Water
 *   set ADMIN_NAME=Owner
 *   set ADMIN_EMAIL=owner@sbr.com
 *   set ADMIN_PASSWORD=Secret@123
 *   node src\seeds\seedInitialSetup.js
 *
 * Optional: COMPANY_PHONE, COMPANY_CITY, COMPANY_STATE, COMPANY_PINCODE, COMPANY_GST,
 *           SUPERADMIN_EMAIL + SUPERADMIN_PASSWORD
 *
 * Safe to run again: existing company, users, categories and warehouse are kept.
 */
const path = require('path');
const fs = require('fs');
const dns = require('dns');
const mongoose = require('../db');
require('dotenv').config({ path: path.join(__dirname, '../..', process.env.ENV_FILE || '.env') });

if (process.env.DNS_SERVERS) dns.setServers(process.env.DNS_SERVERS.split(',').map((s) => s.trim()));
if (!process.env.DEFAULT_PLAN) process.env.DEFAULT_PLAN = 'enterprise';

const Tenant = require('../models/Tenant');
const User = require('../models/User');
const Category = require('../models/Category');
const Warehouse = require('../models/Warehouse');

const env = (k) => (process.env[k] || '').trim();

const DEFAULT_CATEGORIES = [
  ['Packaged Water 250ml', 'packaged_water_250ml', 'finished_good'],
  ['Packaged Water 300ml', 'packaged_water_300ml', 'finished_good'],
  ['Packaged Water 500ml', 'packaged_water_500ml', 'finished_good'],
  ['Packaged Water 1 Litre', 'packaged_water_1l', 'finished_good'],
  ['Packaged Water 2 Litre', 'packaged_water_2l', 'finished_good'],
  ['Packaged Water 5 Litre', 'packaged_water_5l', 'finished_good'],
  ['Water Can 20 Litre', 'water_can_20l', 'finished_good'],
  ['PET Preforms', 'raw_material_preforms', 'raw_material'],
  ['Caps & Closures', 'raw_material_caps', 'raw_material'],
  ['Labels', 'raw_material_labels', 'raw_material'],
  ['Packaging (cartons, shrink film)', 'raw_material_packaging', 'raw_material'],
  ['Jars & Cans (empty)', 'raw_material_jars', 'raw_material'],
  ['Water Treatment Chemicals', 'raw_material_chemicals', 'raw_material'],
  ['Filters & Spares', 'raw_material_filters', 'raw_material'],
  ['Other', 'other', 'other'],
];

async function createAllCollections() {
  // Load every model so each collection and index is created up front.
  const dir = path.join(__dirname, '../models');
  const models = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => require(path.join(dir, f)));
  let n = 0;
  for (const M of models) {
    if (!M || !M.createCollection) continue;
    await M.createCollection().catch(() => {}); // already exists → fine
    await M.createIndexes().catch((e) => console.log(`   (index note for ${M.modelName}: ${e.message})`));
    n++;
  }
  // Stray single-field unique indexes from old versions would block multi-company use.
  for (const [M, name] of [[Category, 'value_1'], [mongoose.model('Production'), 'productionNumber_1']]) {
    const idx = await M.collection.indexes().catch(() => []);
    if (idx.some((i) => i.name === name)) await M.collection.dropIndex(name);
  }
  console.log(`✅ Database ready: ${n} tables with their indexes`);
}

async function createCompany() {
  const companyName = env('COMPANY_NAME');
  const adminEmail = env('ADMIN_EMAIL').toLowerCase();
  if (!companyName || !adminEmail) {
    console.log('ℹ️  COMPANY_NAME / ADMIN_EMAIL not given – skipping company creation');
    return null;
  }
  let user = await User.findOne({ email: adminEmail });
  let tenant = user?.tenant ? await Tenant.findById(user.tenant) : null;

  if (!tenant) {
    const password = env('ADMIN_PASSWORD');
    if (password.length < 6) throw new Error('ADMIN_PASSWORD must be at least 6 characters');
    tenant = await Tenant.create({
      name: companyName,
      email: adminEmail,
      phone: env('COMPANY_PHONE') || undefined,
      gstNumber: env('COMPANY_GST') || undefined,
      address: {
        city: env('COMPANY_CITY') || undefined,
        state: env('COMPANY_STATE') || undefined,
        pincode: env('COMPANY_PINCODE') || undefined,
        country: 'India',
      },
      settings: { invoicePrefix: 'INV' },
    });
    user = await User.create({
      name: env('ADMIN_NAME') || 'Admin',
      email: adminEmail,
      password,
      role: 'admin',
      tenant: tenant._id,
      isOwner: true,
      isActive: true,
    });
    tenant.owner = user._id;
    await tenant.save();
    console.log(`✅ Company created: ${tenant.name} (plan: ${tenant.subscription.plan})`);
    console.log(`✅ Admin login:     ${adminEmail}`);
  } else {
    // Existing install: make sure it has the full plan.
    if (tenant.subscription.plan === 'free') {
      tenant.updateLimitsForPlan(process.env.DEFAULT_PLAN);
      tenant.subscription.status = 'active';
      await tenant.save();
    }
    console.log(`ℹ️  Company already exists: ${tenant.name} – kept as is`);
  }
  return tenant;
}

async function addDefaults(tenant) {
  if (!tenant) return;
  // Each company adds its own categories. Sample categories only with the demo data.
  if (process.env.SEED_DEMO === '1') {
    let added = 0;
    for (const [name, value, type] of DEFAULT_CATEGORIES) {
      const r = await Category.updateOne(
        { tenant: tenant._id, value },
        { $setOnInsert: { tenant: tenant._id, value, name, type, isActive: true, isDefault: false } },
        { upsert: true }
      );
      added += r.upsertedCount || 0;
    }
    console.log(`✅ Sample categories: ${added} added`);
  } else {
    console.log('✅ Categories: none (the company adds its own)');
  }

  const hasWarehouse = await Warehouse.exists({ tenant: tenant._id });
  if (!hasWarehouse) {
    await Warehouse.create({
      tenant: tenant._id,
      code: 'MAIN',
      name: 'Main Warehouse',
      type: 'main',
      isDefault: true,
      address: {
        city: env('COMPANY_CITY') || 'Main',
        state: env('COMPANY_STATE') || 'Tamil Nadu',
        pincode: env('COMPANY_PINCODE') || undefined,
        country: 'India',
      },
    });
    await Tenant.updateOne({ _id: tenant._id }, { $set: { 'usage.warehousesCount': 1 } });
    console.log('✅ Warehouse:  Main Warehouse');
  }
}

async function createSuperAdmin() {
  const email = env('SUPERADMIN_EMAIL').toLowerCase();
  const password = env('SUPERADMIN_PASSWORD');
  if (!email || !password) return;
  let sa = await User.findOne({ email });
  if (sa) {
    sa.role = 'super_admin';
    sa.isActive = true;
    sa.password = password;
    await sa.save();
  } else {
    await User.create({ name: 'GrowInch Owner', email, password, role: 'super_admin', isActive: true });
  }
  console.log(`✅ Super admin: ${email}`);
}

// --interactive: ask for the company / login details on screen (used by 2-SEED-DATABASE.bat)
async function askDetails() {
  const readline = require('readline');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
  // Queue typed/pasted lines so nothing is lost when several arrive at once.
  const lines = [];
  const waiting = [];
  rl.on('line', (l) => (waiting.length ? waiting.shift()(l) : lines.push(l)));
  rl.on('close', () => { while (waiting.length) waiting.shift()(''); });
  const nextLine = () => (lines.length ? Promise.resolve(lines.shift()) : new Promise((res) => waiting.push(res)));
  const ask = async (q, def = '') => {
    process.stdout.write(def ? `${q} [${def}]: ` : `${q}: `);
    const a = (await nextLine()).trim();
    if (!process.stdin.isTTY) process.stdout.write(`${a}\n`);
    return a || def;
  };
  const askRequired = async (q, check, hint) => {
    for (let tries = 0; ; tries++) {
      if (tries >= 5) throw new Error(`No valid answer for "${q}"`);
      const a = await ask(q);
      if (check(a)) return a;
      console.log(`   ${hint}`);
    }
  };
  console.log('\nCompany details (shown on invoices; can be changed later in Settings → Company)');
  process.env.COMPANY_NAME = await askRequired('Company name', (a) => a.length >= 2, 'Please enter the company name.');
  process.env.COMPANY_CITY = await ask('City', 'Kovilpatti');
  process.env.COMPANY_STATE = await ask('State', 'Tamil Nadu');
  process.env.COMPANY_PINCODE = await ask('PIN code (optional)');
  process.env.COMPANY_PHONE = await ask('Phone (optional)');
  process.env.COMPANY_GST = await ask('GST number (optional)');
  console.log('\nAdmin login for the company (the owner / manager)');
  process.env.ADMIN_NAME = await ask('Admin name', 'Admin');
  process.env.ADMIN_EMAIL = await askRequired('Admin email (used to log in)', (a) => /^\S+@\S+\.\S+$/.test(a), 'Please enter a valid email address.');
  process.env.ADMIN_PASSWORD = await askRequired('Admin password (min 8 characters)', (a) => a.length >= 8, 'At least 8 characters, please.');
  const sa = (await ask('\nAlso create the GrowInch super admin login? (y/n)', 'n')).toLowerCase();
  if (sa.startsWith('y')) {
    process.env.SUPERADMIN_EMAIL = await ask('Super admin email', 'owner@growinch.com');
    process.env.SUPERADMIN_PASSWORD = await askRequired('Super admin password (min 8 characters)', (a) => a.length >= 8, 'At least 8 characters, please.');
  }
  console.log('');
  const demo = (await ask('Add sample data to try the app (products, customers, invoices…)? (y/n)', 'n')).toLowerCase();
  process.env.SEED_DEMO = demo.startsWith('y') ? '1' : '';
  rl.close();
}

(async () => {
  try {
    if (process.argv.includes('--interactive')) await askDetails();
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set (run 1-SETUP.bat first)');
    await mongoose.connect(process.env.DATABASE_URL, { serverSelectionTimeoutMS: 10000 });
    console.log(`Connected to ${process.env.DATABASE_URL.replace(/\/\/[^@]*@/, '//***@')}`);
    await createAllCollections();
    const tenant = await createCompany();
    await addDefaults(tenant);
    await createSuperAdmin();
    if (process.env.SEED_DEMO === '1' && tenant) {
      // Sample data: 2 records in every module, tagged so it can be removed/re-run safely.
      const { spawnSync } = require('child_process');
      await mongoose.disconnect();
      console.log('Adding sample data…');
      const r = spawnSync(process.execPath, [path.join(__dirname, 'seedMiniDemo.js')], {
        stdio: 'inherit',
        env: { ...process.env, SEED_TENANT_NAME: tenant.name, SEED_PREFIX: 'DEMO' },
      });
      if (r.status !== 0) console.log('⚠️  Sample data could not be added (the company and logins are ready).');
    }
    console.log('Done.');
    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('❌ Setup failed:', err.message);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  }
})();
