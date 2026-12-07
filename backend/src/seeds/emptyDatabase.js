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
const dns = require('dns');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(__dirname, '../..', process.env.ENV_FILE || '.env') });

if (process.env.DNS_SERVERS) dns.setServers(process.env.DNS_SERVERS.split(',').map((s) => s.trim()));

const KEEP_COLLECTIONS = new Set(['systemsettings']);
const countOnly = process.argv.includes('--count');
const confirmed = process.argv.includes('--yes');

(async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set (run 1-SETUP.bat first)');
  if (!countOnly && !confirmed) throw new Error('Refusing to delete without --yes');

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  const db = mongoose.connection.db;
  console.log(`Database: ${db.databaseName}`);

  const collections = (await db.listCollections({}, { nameOnly: true }).toArray())
    .map((c) => c.name)
    .filter((n) => !n.startsWith('system.'))
    .sort();

  let total = 0;
  for (const name of collections) {
    const col = db.collection(name);
    const keep = KEEP_COLLECTIONS.has(name);
    const filter = name === 'users' ? { role: { $ne: 'super_admin' } } : {};
    const n = keep ? 0 : await col.countDocuments(filter);
    if (countOnly) {
      if (n) console.log(`  ${name.padEnd(28)} ${n}`);
    } else if (n) {
      await col.deleteMany(filter);
      console.log(`  emptied ${name.padEnd(28)} ${n} removed`);
    }
    total += n;
  }

  const supers = await db.collection('users').countDocuments({ role: 'super_admin' }).catch(() => 0);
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
