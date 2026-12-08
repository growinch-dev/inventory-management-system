/**
 * Empties the GrowInch database: deletes every company, user, product, invoice, etc.
 *
 * KEPT (so the laptop keeps working):
 *   - the licence activation      (collection "systemsettings")
 *   - GrowInch super admin logins (users with role super_admin)
 *   - all tables (collections) and their indexes - only the rows are removed
 *
 * Usage:  ENV_FILE=.env.laptop node src/seeds/emptyDatabase.js --yes
 *         add --count to only show what is in the database (deletes nothing)
 */
const path = require('path');
const mongoose = require('../db');
require('dotenv').config({ path: path.join(__dirname, '../..', process.env.ENV_FILE || '.env') });


const KEEP_COLLECTIONS = new Set(['systemsettings']);
const countOnly = process.argv.includes('--count');
const confirmed = process.argv.includes('--yes');

(async () => {
  const uri = process.env.DATABASE_URL;
  if (!uri) throw new Error('DATABASE_URL is not set (run 1-SETUP.bat first)');
  if (!countOnly && !confirmed) throw new Error('Refusing to delete without --yes');

  await mongoose.connect(uri);
  // load every model so each table is known
  for (const f of require('fs').readdirSync(path.join(__dirname, '../models'))) require(path.join(__dirname, '../models', f));
  require('../services/licenseService');
  await mongoose.syncAll();
  console.log(`Database: ${mongoose.connection.name}`);

  let total = 0;
  for (const M of Object.values(mongoose.models).sort((a, b) => a.collectionName.localeCompare(b.collectionName))) {
    const name = M.collectionName;
    const keep = KEEP_COLLECTIONS.has(name);
    const filter = name === 'users' ? { role: { $ne: 'super_admin' } } : {};
    const n = keep ? 0 : await M.countDocuments(filter);
    if (countOnly) {
      if (n) console.log(`  ${name.padEnd(28)} ${n}`);
    } else if (n) {
      await M.deleteMany(filter);
      console.log(`  emptied ${name.padEnd(28)} ${n} removed`);
    }
    total += n;
  }

  const supers = await mongoose.model('User').countDocuments({ role: 'super_admin' }).catch(() => 0);
  if (countOnly) {
    console.log(`Rows that would be removed: ${total}`);
  } else {
    console.log(`\nDone: ${total} rows removed. Kept: licence, ${supers} super admin login(s), all tables.`);
  }
  await mongoose.disconnect();
})().catch(async (e) => {
  console.error('[X] ' + e.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
