/**
 * Copies an existing GrowInch MongoDB database (Atlas or a laptop) into PostgreSQL.
 *
 *   cd backend
 *   npm install mongodb --no-save          (only needed for this copy)
 *   node src/seeds/copyFromMongo.js "mongodb+srv://user:pass@cluster0.xxxx.mongodb.net/growinch-inventory"
 *
 * Target = DATABASE_URL in backend/.env (or the file named by ENV_FILE).
 * Keeps every record id, so links between records stay intact. Safe to run
 * again: records that are already in PostgreSQL are skipped (not duplicated).
 * Nothing is changed in MongoDB.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../..', process.env.ENV_FILE || '.env') });
const fs = require('fs');
const db = require('../db');

const mongoUrl = process.argv[2] || process.env.MONGODB_URI;

// BSON values -> plain values the PostgreSQL layer understands
function plain(v) {
  if (v === null || v === undefined) return v;
  if (v instanceof Date) return v;
  if (Array.isArray(v)) return v.map(plain);
  if (typeof v === 'object') {
    switch (v._bsontype) {
      case 'ObjectId': case 'ObjectID': return v.toHexString();
      case 'Decimal128': return Number(v.toString());
      case 'Long': case 'Int32': case 'Double': return Number(v.valueOf());
      case 'Binary': return v.toString('base64');
      case 'Timestamp': return new Date(v.getHighBits() * 1000);
      default: break;
    }
    const out = {};
    for (const [k, x] of Object.entries(v)) if (k !== '__v') out[k] = plain(x);
    return out;
  }
  return v;
}

(async () => {
  if (!mongoUrl) throw new Error('Give the MongoDB address: node src/seeds/copyFromMongo.js "mongodb://..."');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set in backend/.env');
  let MongoClient;
  try { ({ MongoClient } = require('mongodb')); } catch {
    throw new Error('The MongoDB driver is needed for the copy. Run first:  npm install mongodb --no-save');
  }

  for (const f of fs.readdirSync(path.join(__dirname, '../models'))) require(path.join(__dirname, '../models', f));
  require('../services/licenseService');
  await db.connect(process.env.DATABASE_URL);
  await db.syncAll();
  console.log(`PostgreSQL: ${db.connection.name}`);

  const client = new MongoClient(mongoUrl, { serverSelectionTimeoutMS: 15000 });
  await client.connect();
  const mdb = client.db();
  console.log(`MongoDB:    ${mdb.databaseName}\n`);
  const existing = new Set((await mdb.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));

  let totalIn = 0; let totalNew = 0; let totalFail = 0;
  for (const M of Object.values(db.models).sort((a, b) => a.collectionName.localeCompare(b.collectionName))) {
    if (!existing.has(M.collectionName)) continue;
    let read = 0; let added = 0; let failed = 0;
    const cursor = mdb.collection(M.collectionName).find({});
    for await (const raw of cursor) {
      read += 1;
      try {
        if (await M.importRaw(plain(raw))) added += 1;
      } catch (e) {
        failed += 1;
        if (failed <= 3) console.log(`   ! ${M.collectionName} ${raw._id}: ${e.message.split('\n')[0]}`);
      }
    }
    totalIn += read; totalNew += added; totalFail += failed;
    console.log(`  ${M.collectionName.padEnd(24)} ${String(read).padStart(6)} read  ${String(added).padStart(6)} copied${read - added - failed ? `  ${read - added - failed} already there` : ''}${failed ? `  ${failed} FAILED` : ''}`);
  }
  await client.close();
  await db.disconnect();
  console.log(`\nDone: ${totalNew} of ${totalIn} records copied${totalFail ? `, ${totalFail} failed (see messages above)` : ''}.`);
  if (totalFail) process.exitCode = 1;
})().catch(async (e) => {
  console.error('[X] ' + e.message);
  await db.disconnect().catch(() => {});
  process.exit(1);
});
