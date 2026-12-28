/**
 * GrowInch data layer on PostgreSQL.
 *
 * Exposes the Mongoose API the application already uses (Schema, model, find /
 * findOne / create / save / populate / aggregate / updateOne ...), stored in real
 * PostgreSQL tables:
 *   - one table per model (same names as the old MongoDB collections: invoices, products...)
 *   - "_id" = 24-hex id (primary key), top-level fields = typed columns
 *   - nested objects / arrays / sub-documents = JSONB columns
 * Tables, new columns and indexes are created automatically on start-up.
 *
 * Connection: DATABASE_URL (postgres://user:pass@host:5432/db). Cloud hosts that
 * need TLS: add ?sslmode=require or set DATABASE_SSL=true.
 */
const { Pool, types } = require('pg');
const crypto = require('crypto');
const { AsyncLocalStorage } = require('async_hooks');
const {
  Schema, Types: SchemaTypes, DocArray, ValidationError, castDocument, castNode, storeValue,
  validateDocument, nodeAt, isPOJO, isDocLike,
} = require('./schema');
const { compileFilter, compileSort, Params, q } = require('./filter');
const { runPipeline, getField } = require('./aggregate');
const { applyUpdate, equalityFields, setPath } = require('./update');
const { ObjectId, newId, toHex, isValidObjectId } = require('./objectid');

types.setTypeParser(20, (v) => Number(v)); // bigint (count) -> number
types.setTypeParser(1700, (v) => parseFloat(v)); // numeric -> number

const state = {
  pool: null,
  connecting: null,
  models: {},
  byCollection: {},
  debug: /^(1|true)$/i.test(process.env.DB_DEBUG || ''),
};

// ---------------------------------------------------------------------------
// SQL helpers
// ---------------------------------------------------------------------------
const COLTYPE = { String: 'text', Number: 'double precision', Date: 'timestamptz', Boolean: 'boolean', ObjectId: 'varchar(24)', Mixed: 'jsonb' };
const colType = (node) => (node.kind === 'scalar' ? COLTYPE[node.type] || 'jsonb' : 'jsonb');
const isJsonCol = (node) => colType(node) === 'jsonb';

/** PostgreSQL error -> Mongoose-shaped error the app already understands. */
function mapPgError(err) {
  if (err && err.code === '23505') {
    const keyValue = {};
    const m = /Key \((.+)\)=\((.*)\) already exists/.exec(err.detail || '');
    if (m) {
      const keys = m[1].split(',').map((k) => k.trim().replace(/^\(+|\)+$/g, '').replace(/"/g, '').replace(/::\w+/g, '').replace(/ #>> '\{(.+)\}'/, '.$1').trim());
      const vals = m[2].split(', ');
      keys.forEach((k, i) => { keyValue[k] = keys.length === vals.length ? vals[i] : m[2]; });
    } else keyValue.unknown = '';
    const e = new Error(`E11000 duplicate key error: ${err.detail || err.message}`);
    e.code = 11000;
    e.keyValue = keyValue;
    e.keyPattern = Object.fromEntries(Object.keys(keyValue).map((k) => [k, 1]));
    return e;
  }
  return err;
}

// Everything inside db.withTransaction() uses the same connection, also find() and save()
const transactions = new AsyncLocalStorage();
const activeClient = () => {
  const tx = transactions.getStore();
  return tx && !tx.done ? tx.client : null;
};

async function sql(text, params = [], client = null) {
  if (state.debug) console.log('[sql]', text.replace(/\s+/g, ' ').slice(0, 400), JSON.stringify(params).slice(0, 300));
  try {
    return await (client || activeClient() || state.pool).query(text, params);
  } catch (err) {
    if (state.debug) console.error('[sql error]', err.message, '\n', text);
    throw mapPgError(err);
  }
}

async function withTransaction(fn) {
  const outer = activeClient();
  if (outer) return fn(outer); // part of the transaction that is already open
  const client = await state.pool.connect();
  const tx = { client, done: false };
  try {
    await client.query('BEGIN');
    const out = await transactions.run(tx, () => fn(client));
    // after a failed statement PostgreSQL answers COMMIT with a rollback
    const end = await client.query('COMMIT');
    if (end.command === 'ROLLBACK') throw new Error('Transaction rolled back');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    tx.done = true;
    client.release();
  }
}

const HELPER_FUNCTIONS = `
CREATE OR REPLACE FUNCTION gi_num(t text) RETURNS double precision LANGUAGE plpgsql IMMUTABLE AS $f$
BEGIN RETURN t::double precision; EXCEPTION WHEN others THEN RETURN NULL; END $f$;
CREATE OR REPLACE FUNCTION gi_ts(t text) RETURNS timestamptz LANGUAGE plpgsql STABLE AS $f$
BEGIN RETURN t::timestamptz; EXCEPTION WHEN others THEN RETURN NULL; END $f$;
CREATE OR REPLACE FUNCTION gi_bool(t text) RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $f$
BEGIN RETURN t::boolean; EXCEPTION WHEN others THEN RETURN NULL; END $f$;
`;

// ---------------------------------------------------------------------------
// Connection
// ---------------------------------------------------------------------------
function poolConfig(url) {
  const cfg = { connectionString: url, max: Number(process.env.DB_POOL_MAX || 10) };
  const wantSsl = /^(1|true|require)$/i.test(process.env.DATABASE_SSL || '') || /sslmode=(require|verify-ca|verify-full|prefer)/i.test(url || '');
  if (wantSsl) {
    cfg.ssl = { rejectUnauthorized: /^(1|true)$/i.test(process.env.DATABASE_SSL_STRICT || '') };
    cfg.connectionString = url.replace(/([?&])sslmode=[^&]*&?/i, '$1').replace(/[?&]$/, '');
  }
  return cfg;
}

async function connect(url = process.env.DATABASE_URL) {
  if (state.connecting) return state.connecting;
  if (!url) throw new Error('DATABASE_URL is not set (postgres://user:password@host:5432/database)');
  state.pool = new Pool(poolConfig(url));
  state.pool.on('error', (e) => console.error('PostgreSQL pool error:', e.message));
  state.connecting = (async () => {
    try {
      await sql('SELECT 1');
    } catch (e) {
      if (e.code !== '3D000') throw e; // 3D000 = database does not exist -> create it once
      const u = new URL(url);
      const name = decodeURIComponent(u.pathname.slice(1));
      u.pathname = '/postgres';
      const admin = new Pool({ ...poolConfig(u.toString()), max: 1 });
      try {
        await admin.query(`CREATE DATABASE ${q(name)}`);
        console.log(`Created PostgreSQL database "${name}"`);
      } finally {
        await admin.end().catch(() => {});
      }
      await state.pool.end().catch(() => {});
      state.pool = new Pool(poolConfig(url));
      state.pool.on('error', (err) => console.error('PostgreSQL pool error:', err.message));
      await sql('SELECT 1');
    }
    await sql(HELPER_FUNCTIONS);
    // create / update the tables of every model loaded so far
    // (directly: M.$ready() would wait for this very connection promise)
    for (const M of Object.values(state.models)) {
      if (!M._synced) M._synced = syncModel(M).catch((e) => { M._synced = null; throw e; });
      await M._synced;
    }
    connection.readyState = 1;
    return connection;
  })();
  state.connecting.catch(() => { state.connecting = null; });
  return state.connecting;
}

async function disconnect() {
  if (state.pool) await state.pool.end().catch(() => {});
  state.pool = null;
  state.connecting = null;
  connection.readyState = 0;
  for (const M of Object.values(state.models)) M._synced = null;
}

const connection = {
  readyState: 0,
  get host() { return state.pool ? state.pool.options.host || 'postgres' : null; },
  get name() { if (!state.pool) return ''; if (state.pool.options.database) return state.pool.options.database; try { return decodeURIComponent(new URL(state.pool.options.connectionString).pathname.slice(1)); } catch { return ''; } },
  close: disconnect,
  on() { return connection; },
  once() { return connection; },
};

async function ensureConnected() {
  if (!state.connecting) {
    if (process.env.DATABASE_URL) await connect();
    else throw new Error('Database not connected (DATABASE_URL is not set)');
  }
  await state.connecting;
}

// ---------------------------------------------------------------------------
// Table creation / migration (CREATE TABLE IF NOT EXISTS + ADD COLUMN IF NOT EXISTS)
// ---------------------------------------------------------------------------
const indexName = (table, keys) => {
  let n = `${table}_${keys.join('_')}_idx`.replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase();
  if (n.length > 63) n = `${table.slice(0, 40)}_${crypto.createHash('md5').update(n).digest('hex').slice(0, 12)}_idx`;
  return n;
};

function indexExpr(tree, path) {
  const segs = path.split('.');
  if (path === '_id') return q('_id');
  const node = tree[segs[0]];
  if (!node) return null;
  if (segs.length === 1) return q(segs[0]);
  const leaf = nodeAt(tree, segs);
  if (!leaf || leaf.kind !== 'scalar') return null;
  // arrays in the middle cannot be indexed with a plain expression
  let n = node;
  for (const s of segs.slice(1)) {
    if (n.kind === 'array') return null;
    n = n.kind === 'nested' ? n.children[s] : n.kind === 'subdoc' ? n.schema.tree[s] : null;
    if (!n) return null;
  }
  return `(${q(segs[0])} #>> '{${segs.slice(1).join(',')}}')`;
}

async function syncModel(M) {
  const { schema, collectionName: table } = M;
  const cols = [`${q('_id')} ${schema.idType === 'ObjectId' ? 'varchar(24)' : COLTYPE[schema.idType] || 'text'} PRIMARY KEY`];
  for (const [k, node] of Object.entries(schema.tree)) cols.push(`${q(k)} ${colType(node)}`);
  await sql(`CREATE TABLE IF NOT EXISTS ${q(table)} (${cols.join(', ')})`);
  for (const [k, node] of Object.entries(schema.tree)) {
    await sql(`ALTER TABLE ${q(table)} ADD COLUMN IF NOT EXISTS ${q(k)} ${colType(node)}`);
  }
  const ttl = [];
  for (const [fields, opts = {}] of schema.indexes) {
    const entries = Object.entries(fields);
    if (entries.some(([, v]) => v === 'text' || v === '2dsphere' || v === '2d' || v === 'hashed')) continue;
    const exprs = [];
    for (const [path, dir] of entries) {
      const e = indexExpr(schema.tree, path);
      if (!e) { exprs.length = 0; break; }
      exprs.push(`${e}${dir === -1 ? ' DESC' : ''}`);
    }
    if (!exprs.length) continue;
    if (opts.expireAfterSeconds !== undefined && entries.length === 1) ttl.push({ col: entries[0][0], seconds: Number(opts.expireAfterSeconds) || 0 });
    const name = opts.name ? String(opts.name).slice(0, 63) : indexName(table, entries.map(([p]) => p));
    try {
      await sql(`CREATE ${opts.unique ? 'UNIQUE ' : ''}INDEX IF NOT EXISTS ${q(name)} ON ${q(table)} (${exprs.join(', ')})`);
    } catch (e) {
      console.warn(`⚠️  Index ${name} on ${table} not created: ${e.message}`);
    }
  }
  if (ttl.length && !M._ttlTimer) {
    const sweep = () => Promise.all(ttl.map((t) => sql(
      `DELETE FROM ${q(table)} WHERE ${q(t.col)} IS NOT NULL AND ${q(t.col)} < now() - ($1::text || ' seconds')::interval`, [String(t.seconds)],
    ))).catch(() => {});
    M._ttlTimer = setInterval(sweep, 10 * 60 * 1000);
    M._ttlTimer.unref?.();
    sweep();
  }
}

// ---------------------------------------------------------------------------
// Projection
// ---------------------------------------------------------------------------
function parseProjection(sel) {
  if (!sel) return null;
  const include = new Set(); const exclude = new Set(); const force = new Set();
  if (typeof sel === 'string') {
    for (const tok of sel.split(/\s+/).filter(Boolean)) {
      if (tok.startsWith('+')) force.add(tok.slice(1));
      else if (tok.startsWith('-')) exclude.add(tok.slice(1));
      else include.add(tok);
    }
  } else if (Array.isArray(sel)) {
    sel.forEach((t) => include.add(t));
  } else {
    for (const [k, v] of Object.entries(sel)) {
      if (v === 0 || v === false) exclude.add(k);
      else include.add(k);
    }
  }
  return { include, exclude, force };
}

function mergeProjections(a, b) {
  if (!a) return b;
  if (!b) return a;
  return {
    include: new Set([...a.include, ...b.include]),
    exclude: new Set([...a.exclude, ...b.exclude]),
    force: new Set([...a.force, ...b.force]),
  };
}

/** Removes fields from `obj` according to the projection and schema `select: false`. Returns partial columns. */
function applyProjection(obj, proj, schema) {
  const hidden = Object.entries(schema.tree).filter(([, n]) => n.opts && n.opts.select === false).map(([k]) => k);
  const partial = new Set();
  const inclusion = proj && [...proj.include].some((p) => p !== '_id');
  if (inclusion) {
    const keepId = !proj.exclude.has('_id');
    const tops = new Map();
    for (const p of proj.include) {
      const [top, ...rest] = p.split('.');
      if (!tops.has(top)) tops.set(top, []);
      if (rest.length) tops.get(top).push(rest.join('.'));
      else tops.get(top).push(null);
    }
    for (const p of proj.force || []) if (!tops.has(p)) tops.set(p, [null]);
    for (const key of Object.keys(obj)) {
      if (key === '_id') { if (!keepId) delete obj[key]; continue; }
      if (!tops.has(key)) { delete obj[key]; continue; }
      const subs = tops.get(key);
      if (subs.includes(null) || obj[key] === null || typeof obj[key] !== 'object' || Array.isArray(obj[key])) continue;
      // keep only the listed nested parts (e.g. settings.invoicePrefix)
      const src = obj[key];
      const out = {};
      for (const s of subs) {
        const v = getField(src, s.split('.'));
        if (v !== undefined) setPath(out, s, v);
      }
      obj[key] = out;
      partial.add(key);
    }
  } else {
    for (const p of proj ? proj.exclude : []) {
      const segs = p.split('.');
      if (segs.length === 1) delete obj[p];
      else {
        const parent = getField(obj, segs.slice(0, -1));
        if (parent && typeof parent === 'object') { delete parent[segs[segs.length - 1]]; partial.add(segs[0]); }
      }
    }
    for (const h of hidden) if (!(proj && proj.force.has(h))) delete obj[h];
  }
  return partial;
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------
const ser = (v) => (v === undefined ? undefined : JSON.stringify(v === null ? null : v));

function deepClone(v) {
  if (Array.isArray(v)) return v.map(deepClone);
  if (v instanceof Date) return new Date(v.getTime());
  if (isPOJO(v)) { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = deepClone(x); return o; }
  return v; // primitives, ObjectId, loaded documents
}

async function runHooks(list, ctx, args = []) {
  for (const fn of list || []) {
    if (fn.length > args.length) {
      // legacy style: function (next) { ...; next(); }
      await new Promise((resolve, reject) => {
        const next = (err) => (err ? reject(err) : resolve());
        try {
          const r = fn.call(ctx, ...args, next);
          if (r && typeof r.then === 'function') r.then(resolve, reject);
        } catch (e) { reject(e); }
      });
    } else {
      await fn.call(ctx, ...args);
    }
  }
}

class Document {
  constructor(data = {}, fields, skipInit) {
    Object.defineProperty(this, '$__', { value: { isNew: true, snapshot: {}, partial: new Set(), modified: new Set() }, enumerable: false, writable: true });
    if (skipInit === true) return; // hydrate() fills it
    const M = this.constructor;
    const src = data instanceof Document ? data.toObject() : deepClone(data || {});
    const { schema } = M;
    this._id = src._id !== undefined && src._id !== null ? (schema.idType === 'ObjectId' ? toHex(src._id) : src._id) : (schema.idType === 'ObjectId' ? newId() : undefined);
    for (const k of Object.keys(schema.tree)) if (src[k] !== undefined) this[k] = src[k];
    castDocument(schema, this, true);
  }

  get id() { return this._id === undefined || this._id === null ? null : toHex(this._id); }
  set id(v) { /* ignore, like Mongoose */ }
  get isNew() { return this.$__.isNew; }
  set isNew(v) { this.$__.isNew = !!v; }
  get schema() { return this.constructor.schema; }

  get(path) { return getField(this, String(path).split('.')); }
  set(path, value) {
    if (typeof path === 'object') { for (const [k, v] of Object.entries(path)) this.set(k, v); return this; }
    setPath(this, path, value);
    return this;
  }

  /** Changed since loaded / saved? (no path = anything) */
  isModified(path) {
    const { schema } = this.constructor;
    if (this.$__.isNew) {
      if (!path) return true;
      return [].concat(path).some((p) => getField(this, p.split('.')) !== undefined);
    }
    const paths = path ? [].concat(path) : Object.keys(schema.tree);
    return paths.some((p) => {
      if (this.$__.modified.has(p) || [...this.$__.modified].some((m) => m.startsWith(p + '.') || p.startsWith(m + '.'))) return true;
      const top = p.split('.')[0];
      const node = schema.tree[top];
      if (!node) return false;
      const now = ser(storeValue(node, this[top]));
      if (now === this.$__.snapshot[top]) return false;
      if (p === top) return true;
      const before = this.$__.snapshot[top] === undefined ? undefined : JSON.parse(this.$__.snapshot[top]);
      return JSON.stringify(getField(before, p.split('.').slice(1))) !== JSON.stringify(getField(JSON.parse(now || 'null'), p.split('.').slice(1)));
    });
  }
  isDirectModified(path) { return this.isModified(path); }
  markModified(path) { this.$__.modified.add(path); }
  modifiedPaths() { return Object.keys(this.constructor.schema.tree).filter((k) => this.isModified(k)); }
  isSelected(path) { return this[path.split('.')[0]] !== undefined; }
  $isDefault() { return false; }
  equals(other) { return other && toHex(other._id) === toHex(this._id); }

  async validate(paths) {
    const M = this.constructor;
    await runHooks(M.schema.hooks.pre.validate, this);
    castDocument(M.schema, this, this.$__.isNew);
    await validateDocument(M.schema, this, M.modelName, paths ? [].concat(paths) : null);
    await runHooks(M.schema.hooks.post.validate, this, [this]);
  }
  validateSync() { return undefined; }

  async save(options = {}) {
    const M = this.constructor;
    await M.$ready();
    const { schema } = M;
    if (options.validateBeforeSave !== false) await this.validate();
    else castDocument(schema, this, this.$__.isNew);
    await runHooks(schema.hooks.pre.save, this);
    castDocument(schema, this, this.$__.isNew);

    const now = new Date();
    if (schema.options.timestamps && options.timestamps !== false) {
      if (this.$__.isNew) { if (!this.createdAt) this.createdAt = now; this.updatedAt = now; }
      else if (this.modifiedPaths().some((p) => p !== 'updatedAt')) this.updatedAt = now;
    }

    if (this.$__.isNew) {
      if (this._id === undefined || this._id === null) this._id = schema.idType === 'ObjectId' ? newId() : this._id;
      const row = await insertRow(M, this);
      if (row && schema.tree.createdAt && !this.createdAt) this.createdAt = row.createdAt;
    } else {
      const changed = Object.keys(schema.tree).filter((k) => this.isModified(k));
      if (changed.length) {
        const P = new Params();
        const sets = changed.map((k) => {
          const node = schema.tree[k];
          const v = storeValue(node, this[k]);
          if (isJsonCol(node)) {
            const ph = `${P.add(v === undefined ? null : JSON.stringify(v))}::jsonb`;
            // a partly-loaded JSON column (select('settings.x')) is merged, not replaced
            return this.$__.partial.has(k) ? `${q(k)} = COALESCE(${q(k)}, '{}'::jsonb) || ${ph}` : `${q(k)} = ${ph}`;
          }
          return `${q(k)} = ${P.add(v === undefined ? null : v)}`;
        });
        const res = await sql(`UPDATE ${q(M.collectionName)} SET ${sets.join(', ')} WHERE ${q('_id')} = ${P.add(this._id)}`, P.values);
        if (res.rowCount === 0) {
          const e = new Error(`No document found for query "{ _id: '${this._id}' }" on model "${M.modelName}"`);
          e.name = 'DocumentNotFoundError';
          throw e;
        }
      }
    }
    this.$__.isNew = false;
    this.$__.modified.clear();
    this.$__.snapshot = snapshotOf(M, this);
    await runHooks(schema.hooks.post.save, this, [this]);
    return this;
  }

  async deleteOne() {
    const M = this.constructor;
    await M.$ready();
    await runHooks(M.schema.hooks.pre.deleteOne, this);
    await sql(`DELETE FROM ${q(M.collectionName)} WHERE ${q('_id')} = $1`, [this._id]);
    await runHooks(M.schema.hooks.post.deleteOne, this, [this]);
    return this;
  }
  async remove() { return this.deleteOne(); }

  async populate(...args) {
    await populateDocs(this.constructor, [this], normalizePopulate(args), false);
    return this;
  }
  populated(path) { const v = this.get(path); return isDocLike(v) ? v._id : undefined; }
  depopulate(path) {
    const v = this.get(path);
    if (isDocLike(v)) this.set(path, v._id);
    return this;
  }

  toObject(options = {}) { return toPlain(this, { ...options }); }
  toJSON(options) {
    const defaults = this.constructor.schema.options.toJSON || {};
    return toPlain(this, { ...defaults, ...(options || {}) });
  }
  inspect() { return this.toObject(); }
  [Symbol.for('nodejs.util.inspect.custom')]() { return this.toObject(); }
}

function snapshotOf(M, doc) {
  const snap = {};
  for (const [k, node] of Object.entries(M.schema.tree)) snap[k] = ser(storeValue(node, doc[k]));
  return snap;
}

/** Plain copy: nested documents converted, virtuals when asked. */
function toPlain(doc, options) {
  const M = doc.constructor;
  const conv = (v) => {
    if (v instanceof Document) return toPlain(v, options);
    if (v instanceof ObjectId) return v.hex;
    if (Array.isArray(v)) return v.map(conv);
    if (v instanceof Date) return new Date(v.getTime());
    if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = conv(v[k]); return o; }
    return v;
  };
  const out = {};
  if (doc._id !== undefined) out._id = doc._id;
  for (const k of Object.keys(doc)) {
    if (k === '_id') continue;
    if (!(k in M.schema.tree) && !(k in (M.schema.virtuals || {}))) {
      // keep values attached by code only when they are plain data (Mongoose drops them)
      if (options.keepExtra !== false && !M.schema.options.strict) continue;
    }
    const v = doc[k];
    if (v === undefined) continue;
    out[k] = conv(v);
  }
  if (options.virtuals) {
    if (out._id !== undefined && options.id !== false && M.schema.options.id !== false) out.id = toHex(out._id);
    for (const [name, v] of Object.entries(M.schema.virtuals || {})) {
      if (v.get) {
        try { out[name] = conv(v.get.call(doc)); } catch { /* virtual on missing data */ }
      }
    }
  }
  if (typeof options.transform === 'function') {
    const r = options.transform(doc, out, options);
    if (r !== undefined) return r;
  }
  if (options.versionKey === false) delete out.__v;
  return out;
}

// row from PostgreSQL -> document (or plain object with lean)
function hydrate(M, row, { lean = false, projection = null } = {}) {
  const { schema } = M;
  const data = { _id: row._id };
  for (const k of Object.keys(schema.tree)) {
    const v = row[k];
    if (v !== null && v !== undefined) data[k] = v;
  }
  try { castDocument(schema, data, !lean); } catch { /* keep stored values as they are */ }
  if (lean) {
    const partial = applyProjection(data, projection, schema);
    void partial;
    return data;
  }
  const doc = new M(undefined, undefined, true);
  for (const [k, v] of Object.entries(data)) doc[k] = v;
  doc.$__.isNew = false;
  // projection first: fields not loaded are never written back on save()
  doc.$__.partial = applyProjection(doc, projection, schema);
  doc.$__.snapshot = snapshotOf(M, doc);
  return doc;
}

/** INSERT one document (no hooks). */
async function insertRow(M, doc, client, { skipExisting = false } = {}) {
  const { schema } = M;
  const cols = [q('_id')];
  const P = new Params();
  const vals = [P.add(doc._id)];
  for (const [k, node] of Object.entries(schema.tree)) {
    const v = storeValue(node, doc[k]);
    if (v === undefined) continue;
    cols.push(q(k));
    vals.push(isJsonCol(node) ? `${P.add(v === null ? null : JSON.stringify(v))}::jsonb` : P.add(v));
  }
  const res = await sql(`INSERT INTO ${q(M.collectionName)} (${cols.join(', ')}) VALUES (${vals.join(', ')})${skipExisting ? ` ON CONFLICT (${q('_id')}) DO NOTHING` : ''} RETURNING *`, P.values, client);
  return res.rows[0];
}

// ---------------------------------------------------------------------------
// Populate
// ---------------------------------------------------------------------------
function normalizePopulate(args) {
  const out = [];
  const add = (spec, select) => {
    if (!spec) return;
    if (Array.isArray(spec)) { spec.forEach((s) => add(s)); return; }
    if (typeof spec === 'string') {
      spec.split(/\s+/).filter(Boolean).forEach((p) => out.push({ path: p, select }));
      return;
    }
    if (typeof spec === 'object') {
      if (typeof spec.path === 'string' && spec.path.includes(' ')) spec.path.split(/\s+/).filter(Boolean).forEach((p) => out.push({ ...spec, path: p }));
      else out.push(spec);
    }
  };
  if (args.length === 2 && typeof args[0] === 'string' && (typeof args[1] === 'string' || isPOJO(args[1]))) add(args[0], args[1]);
  else args.forEach((a) => add(a));
  return out;
}

/** Walk `segs` of `obj`, calling fn(container, key, value) at each leaf (through arrays). */
function eachLeaf(obj, segs, fn) {
  if (obj === null || obj === undefined) return;
  const [s, ...rest] = segs;
  if (Array.isArray(obj)) { obj.forEach((el) => eachLeaf(el, segs, fn)); return; }
  if (typeof obj !== 'object') return;
  if (!rest.length) { fn(obj, s, obj[s]); return; }
  eachLeaf(obj[s], rest, fn);
}

async function populateDocs(M, docs, specs, lean) {
  const list = docs.filter(Boolean);
  if (!list.length || !specs.length) return docs;
  for (const spec of specs) {
    const path = spec.path;
    const segs = path.split('.');
    const node = nodeAt(M.schema.tree, segs);
    const leaf = node && node.kind === 'array' ? node.of : node;
    const refPath = leaf && leaf.opts && leaf.opts.refPath;
    const fixedRef = spec.model ? (typeof spec.model === 'string' ? spec.model : spec.model.modelName) : leaf && leaf.opts && leaf.opts.ref;
    if (!fixedRef && !refPath) continue; // not a reference path: nothing to do (Mongoose ignores it too)

    // which model each id belongs to
    const want = new Map(); // modelName -> Set(ids)
    const modelFor = (doc) => {
      if (fixedRef) return typeof fixedRef === 'function' ? fixedRef.call(doc, doc) : fixedRef;
      return getField(doc, refPath.split('.'));
    };
    for (const doc of list) {
      const mName = modelFor(doc);
      if (!mName || !state.models[mName]) continue;
      eachLeaf(doc, segs, (c, k, v) => {
        const ids = Array.isArray(v) ? v : [v];
        for (const id of ids) {
          if (id === null || id === undefined) continue;
          const hex = toHex(isDocLike(id) ? id._id : id);
          if (!isValidObjectId(hex)) continue;
          if (!want.has(mName)) want.set(mName, new Set());
          want.get(mName).add(hex);
        }
      });
    }
    const found = new Map(); // modelName -> Map(id -> doc)
    for (const [mName, ids] of want) {
      const R = state.models[mName];
      let qy = R.find({ ...(spec.match || {}), _id: { $in: [...ids] } });
      if (spec.select) qy = qy.select(spec.select);
      if (spec.populate) qy = qy.populate(spec.populate);
      if (lean || spec.options?.lean) qy = qy.lean();
      const rows = await qy;
      found.set(mName, new Map(rows.map((r) => [toHex(r._id), r])));
    }
    for (const doc of list) {
      const mName = modelFor(doc);
      const map = found.get(mName);
      if (!map) continue;
      eachLeaf(doc, segs, (c, k, v) => {
        if (Array.isArray(v)) {
          const arr = v.map((id) => map.get(toHex(isDocLike(id) ? id._id : id))).filter(Boolean);
          c[k] = v instanceof DocArray ? DocArray.from(arr) : arr;
        } else if (v !== null && v !== undefined) {
          c[k] = map.get(toHex(isDocLike(v) ? v._id : v)) || null;
        }
      });
    }
  }
  return docs;
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------
class Query {
  constructor(M, op, filter, extra = {}) {
    this.model = M;
    this.op = op;
    this.filter = filter || {};
    this.extra = extra;
    this.options = {};
    this._sort = null; this._skip = undefined; this._limit = undefined;
    this._proj = null; this._populate = []; this._lean = false; this._orFail = null;
  }
  sort(s) { this._sort = s; return this; }
  skip(n) { this._skip = n === undefined || n === null ? undefined : Number(n); return this; }
  limit(n) { this._limit = n === undefined || n === null ? undefined : Number(n); return this; }
  select(p) { this._proj = mergeProjections(this._proj, parseProjection(p)); return this; }
  populate(...args) { this._populate.push(...normalizePopulate(args)); return this; }
  lean(v = true) { this._lean = !!v; return this; }
  /** Inside db.withTransaction(): others wait until it ends before they can change this document. */
  forUpdate() { this._lock = true; return this; }
  where(field, value) { if (typeof field === 'object') Object.assign(this.filter, field); else this.filter[field] = value; return this; }
  setOptions(o = {}) { Object.assign(this.options, o); if (o.sort) this._sort = o.sort; if (o.limit) this._limit = o.limit; if (o.skip) this._skip = o.skip; if (o.lean) this._lean = true; return this; }
  session() { return this; }
  read() { return this; }
  hint() { return this; }
  collation() { return this; }
  maxTimeMS() { return this; }
  allowDiskUse() { return this; }
  comment() { return this; }
  countDocuments(f) { if (f) Object.assign(this.filter, f); this.op = 'count'; return this; }
  orFail(err) { this._orFail = err || true; return this; }
  getFilter() { return this.filter; }
  getQuery() { return this.filter; }
  exec() { return this._run(); }
  then(res, rej) { return this._run().then(res, rej); }
  catch(rej) { return this._run().catch(rej); }
  finally(f) { return this._run().finally(f); }

  _where(P) {
    const M = this.model;
    return compileFilter({ tree: M.schema.tree, idType: M.schema.idType }, this.filter, P);
  }

  async _rows(limit, forUpdate, client) {
    const M = this.model;
    const P = new Params();
    let text = `SELECT * FROM ${q(M.collectionName)} WHERE ${this._where(P)}${compileSort(M.schema.tree, this._sort)}`;
    const lim = limit !== undefined ? limit : this._limit;
    if (lim) text += ` LIMIT ${Number(lim)}`;
    if (this._skip) text += ` OFFSET ${Number(this._skip)}`;
    if (forUpdate) text += ' FOR UPDATE';
    return (await sql(text, P.values, client)).rows;
  }

  async _finish(rows) {
    const M = this.model;
    const docs = rows.map((r) => hydrate(M, r, { lean: this._lean, projection: this._proj }));
    if (this._populate.length) await populateDocs(M, docs, this._populate, this._lean);
    return docs;
  }

  async _run() {
    const M = this.model;
    await M.$ready();
    let out;
    switch (this.op) {
      case 'find':
        out = await this._finish(await this._rows());
        break;
      case 'findOne': {
        if (this.extra.nullResult) { out = null; break; }
        out = (await this._finish(await this._rows(1, this._lock && !!activeClient())))[0] || null;
        break;
      }
      case 'count': {
        const P = new Params();
        out = (await sql(`SELECT count(*)::int AS n FROM ${q(M.collectionName)} WHERE ${this._where(P)}`, P.values)).rows[0].n;
        break;
      }
      case 'exists': {
        const P = new Params();
        const r = (await sql(`SELECT ${q('_id')} FROM ${q(M.collectionName)} WHERE ${this._where(P)} LIMIT 1`, P.values)).rows[0];
        out = r ? { _id: r._id } : null;
        break;
      }
      case 'distinct': {
        const rows = await this._rows(null);
        const seen = new Map();
        for (const r of rows) {
          const d = hydrate(M, r, { lean: true });
          const v = getField(d, this.extra.field.split('.'));
          for (const x of Array.isArray(v) ? v.flat(Infinity) : [v]) if (x !== undefined && x !== null) seen.set(JSON.stringify(x), x);
        }
        out = [...seen.values()];
        break;
      }
      case 'updateOne': case 'updateMany': case 'findOneAndUpdate':
        out = await this._update();
        break;
      case 'deleteOne': case 'deleteMany': case 'findOneAndDelete':
        out = await this._delete();
        break;
      default:
        throw new Error(`Unknown query ${this.op}`);
    }
    if (this._orFail && (out === null || (Array.isArray(out) && !out.length))) {
      if (this._orFail === true) { const e = new Error(`No document found for query on model "${M.modelName}"`); e.name = 'DocumentNotFoundError'; throw e; }
      throw typeof this._orFail === 'function' ? this._orFail() : this._orFail;
    }
    return out;
  }

  async _update() {
    const M = this.model;
    const { schema } = M;
    const { update } = this.extra;
    const opts = { ...this.options, ...(this.extra.options || {}) };
    const many = this.op === 'updateMany';
    const returnNew = opts.new === true || opts.returnDocument === 'after' || opts.returnOriginal === false;

    const result = await withTransaction(async (client) => {
      const rows = await this._rows(many ? undefined : 1, true, client);
      const before = [];
      const after = [];
      for (const row of rows) {
        const plain = rawPlain(M, row); // full stored row (incl. hidden fields such as password)
        before.push(row);
        const touched = applyUpdate(plain, update, { filter: this.filter });
        castDocument(schema, plain, false);
        if (opts.runValidators) await validateDocument(schema, plain, M.modelName, touched.map((t) => t.split('.')[0]));
        if (schema.options.timestamps && opts.timestamps !== false && touched.length) plain.updatedAt = new Date();
        const P = new Params();
        const sets = [];
        for (const [k, node] of Object.entries(schema.tree)) {
          const v = storeValue(node, plain[k]);
          const old = row[k] === null || row[k] === undefined ? undefined : ser(storeValue(node, castNode(node, deepClone(row[k]), k, false)));
          if (ser(v === undefined ? undefined : v) === old || (v === undefined && old === undefined)) continue;
          sets.push(`${q(k)} = ${isJsonCol(node) ? `${P.add(v === undefined || v === null ? null : JSON.stringify(v))}::jsonb` : P.add(v === undefined ? null : v)}`);
        }
        if (sets.length) {
          const r = await sql(`UPDATE ${q(M.collectionName)} SET ${sets.join(', ')} WHERE ${q('_id')} = ${P.add(row._id)} RETURNING *`, P.values, client);
          after.push(r.rows[0]);
        } else after.push(row);
      }
      let upserted = null;
      if (!rows.length && opts.upsert) {
        const base = {};
        for (const [k, v] of Object.entries(equalityFields(this.filter))) setPath(base, k, v);
        applyUpdate(base, update, { filter: this.filter, isInsert: true });
        const doc = new M(base);
        if (opts.runValidators) await validateDocument(schema, doc, M.modelName);
        if (schema.options.timestamps) { doc.createdAt = doc.createdAt || new Date(); doc.updatedAt = new Date(); }
        upserted = await insertRow(M, doc, client);
        after.push(upserted);
      }
      return { rows, before, after, upserted, modified: after.length - (upserted ? 1 : 0) };
    });

    if (this.op === 'findOneAndUpdate') {
      const row = returnNew ? result.after[0] : result.before[0];
      if (!row) return null;
      return (await this._finish([row]))[0];
    }
    return {
      acknowledged: true,
      matchedCount: result.rows.length,
      modifiedCount: result.modified,
      upsertedId: result.upserted ? result.upserted._id : null,
      upsertedCount: result.upserted ? 1 : 0,
      n: result.rows.length,
      nModified: result.modified,
    };
  }

  async _delete() {
    const M = this.model;
    const P = new Params();
    const where = this._where(P);
    if (this.op === 'deleteMany') {
      const r = await sql(`DELETE FROM ${q(M.collectionName)} WHERE ${where}`, P.values);
      return { acknowledged: true, deletedCount: r.rowCount };
    }
    const r = await sql(
      `DELETE FROM ${q(M.collectionName)} WHERE ${q('_id')} IN (SELECT ${q('_id')} FROM ${q(M.collectionName)} WHERE ${where}${compileSort(M.schema.tree, this._sort)} LIMIT 1) RETURNING *`,
      P.values,
    );
    if (this.op === 'deleteOne') return { acknowledged: true, deletedCount: r.rowCount };
    return r.rows[0] ? (await this._finish([r.rows[0]]))[0] : null;
  }
}

// ---------------------------------------------------------------------------
// Aggregation
// ---------------------------------------------------------------------------
class Aggregate {
  constructor(M, pipeline) { this.model = M; this.pipeline = pipeline || []; }
  append(...stages) { this.pipeline.push(...stages); return this; }
  match(f) { return this.append({ $match: f }); }
  group(g) { return this.append({ $group: g }); }
  sort(s) { return this.append({ $sort: s }); }
  limit(n) { return this.append({ $limit: n }); }
  project(p) { return this.append({ $project: p }); }
  allowDiskUse() { return this; }
  option() { return this; }
  read() { return this; }
  session() { return this; }
  exec() { return this._run(); }
  then(res, rej) { return this._run().then(res, rej); }
  catch(rej) { return this._run().catch(rej); }

  async _run() {
    const M = this.model;
    await M.$ready();
    // leading $match stages -> SQL
    const matches = [];
    let i = 0;
    while (i < this.pipeline.length && this.pipeline[i].$match && !JSON.stringify(this.pipeline[i].$match).includes('$$')) {
      matches.push(this.pipeline[i].$match);
      i += 1;
    }
    const rows = await new Query(M, 'find', matches.length ? { $and: matches } : {})._rows();
    const docs = rows.map((r) => rawPlain(M, r));
    return runPipeline(docs, this.pipeline.slice(i), { load: loadCollection });
  }
}

/** Stored data as plain object for aggregation (no defaults; missing = undefined). */
function rawPlain(M, row) {
  const data = { _id: row._id };
  for (const k of Object.keys(M.schema.tree)) if (row[k] !== null && row[k] !== undefined) data[k] = deepClone(row[k]);
  try { castDocument(M.schema, data, false); } catch { /* stored value kept */ }
  return data;
}

async function loadCollection(name, filter) {
  const M = state.byCollection[name] || state.models[name];
  if (!M) throw new Error(`$lookup: unknown collection "${name}"`);
  await M.$ready();
  // like MongoDB, values of the wrong type simply match nothing (no cast error)
  const f = { ...(filter || {}) };
  for (const [k, cond] of Object.entries(f)) {
    const node = k === '_id' ? { kind: 'scalar', type: M.schema.idType } : nodeAt(M.schema.tree, k.split('.'));
    const t = node && (node.kind === 'array' ? node.of : node);
    if (t && t.kind === 'scalar' && t.type === 'ObjectId' && cond && Array.isArray(cond.$in)) {
      f[k] = { $in: cond.$in.filter((v) => isValidObjectId(toHex(v))) };
    }
  }
  const rows = await new Query(M, 'find', f)._rows();
  return rows.map((r) => rawPlain(M, r));
}

// ---------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------
function pluralize(name) {
  const s = name.toLowerCase();
  if (/[^aeiou]y$/.test(s)) return `${s.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/.test(s)) return `${s}es`;
  return `${s}s`;
}

function model(name, schema, collection) {
  if (!schema) {
    if (!state.models[name]) {
      const e = new Error(`Schema hasn't been registered for model "${name}".`);
      e.name = 'MissingSchemaError';
      throw e;
    }
    return state.models[name];
  }
  if (state.models[name]) return state.models[name];
  if (!(schema instanceof Schema)) schema = new Schema(schema);
  const collectionName = collection || schema.options.collection || pluralize(name);

  const M = class extends Document {};
  Object.defineProperty(M, 'name', { value: name });
  M.modelName = name;
  M.schema = schema;
  M.collectionName = collectionName;
  M.base = api;
  M.db = connection;

  // instance methods + virtuals
  for (const [k, fn] of Object.entries(schema.methods)) M.prototype[k] = fn;
  for (const [k, v] of Object.entries(schema.virtuals)) {
    if (k === 'id') continue;
    Object.defineProperty(M.prototype, k, {
      get() { return v.get ? v.get.call(this) : undefined; },
      set(val) { if (v.set) v.set.call(this, val); },
      configurable: true,
    });
  }

  M.$ready = async () => {
    await ensureConnected();
    if (!M._synced) M._synced = syncModel(M).catch((e) => { M._synced = null; throw e; });
    return M._synced;
  };

  M.find = (filter, projection, options) => {
    const qy = new Query(M, 'find', filter);
    if (projection) qy.select(projection);
    if (options) qy.setOptions(options);
    return qy;
  };
  M.findOne = (filter, projection, options) => {
    const qy = new Query(M, 'findOne', filter);
    if (projection) qy.select(projection);
    if (options) qy.setOptions(options);
    return qy;
  };
  M.findById = (id, projection, options) => {
    const nullResult = id === undefined || id === null;
    const qy = new Query(M, 'findOne', nullResult ? {} : { _id: isDocLike(id) ? id._id : id }, { nullResult });
    if (projection) qy.select(projection);
    if (options) qy.setOptions(options);
    return qy;
  };
  M.countDocuments = (filter) => new Query(M, 'count', filter);
  M.estimatedDocumentCount = () => new Query(M, 'count', {});
  M.exists = (filter) => new Query(M, 'exists', filter);
  M.distinct = (field, filter) => new Query(M, 'distinct', filter, { field });
  M.where = (field, value) => new Query(M, 'find', {}).where(field, value);

  M.updateOne = (filter, update, options) => new Query(M, 'updateOne', filter, { update, options });
  M.updateMany = (filter, update, options) => new Query(M, 'updateMany', filter, { update, options });
  M.findOneAndUpdate = (filter, update, options = {}) => {
    const qy = new Query(M, 'findOneAndUpdate', filter, { update, options });
    if (options.projection || options.fields || options.select) qy.select(options.projection || options.fields || options.select);
    if (options.sort) qy.sort(options.sort);
    if (options.lean) qy.lean();
    if (options.populate) qy.populate(options.populate);
    return qy;
  };
  M.findByIdAndUpdate = (id, update, options) => M.findOneAndUpdate({ _id: isDocLike(id) ? id._id : id }, update, options);
  M.deleteOne = (filter) => new Query(M, 'deleteOne', filter);
  M.deleteMany = (filter) => new Query(M, 'deleteMany', filter);
  M.findOneAndDelete = (filter, options = {}) => { const qy = new Query(M, 'findOneAndDelete', filter); if (options.sort) qy.sort(options.sort); return qy; };
  M.findByIdAndDelete = (id) => M.findOneAndDelete({ _id: id });
  M.findOneAndRemove = M.findOneAndDelete;
  M.findByIdAndRemove = M.findByIdAndDelete;

  M.create = async (...args) => {
    let docs = args[0];
    const single = !Array.isArray(docs);
    if (args.length > 1 && !(isPOJO(args[1]) && Object.keys(args[1]).every((k) => ['session', 'validateBeforeSave', 'ordered', 'timestamps'].includes(k)))) {
      docs = args.filter((a) => a && typeof a === 'object');
    }
    const list = Array.isArray(docs) ? docs : [docs];
    const out = [];
    for (const d of list) out.push(await new M(d).save());
    return single && args.length <= 2 ? out[0] : out;
  };
  M.insertMany = async (list, options = {}) => {
    await M.$ready();
    const ordered = options.ordered !== false;
    const inserted = [];
    const errors = [];
    for (const d of list || []) {
      try {
        const doc = d instanceof M ? d : new M(d);
        await doc.validate();
        if (schema.options.timestamps) { doc.createdAt = doc.createdAt || new Date(); doc.updatedAt = doc.updatedAt || new Date(); }
        await insertRow(M, doc);
        doc.$__.isNew = false;
        doc.$__.snapshot = snapshotOf(M, doc);
        inserted.push(options.lean ? doc.toObject() : doc);
      } catch (e) {
        if (ordered) { e.insertedDocs = inserted; throw e; }
        errors.push(e);
      }
    }
    if (errors.length) {
      const e = errors[0];
      e.insertedDocs = inserted;
      e.writeErrors = errors;
      throw e;
    }
    return inserted;
  };
  M.aggregate = (pipeline) => new Aggregate(M, pipeline);
  /** Copy a stored record as-is (keeps its _id and dates; no hooks). Returns false if the _id already exists. */
  M.importRaw = async (data) => {
    await M.$ready();
    const doc = new M(data);
    if (schema.options.timestamps) { doc.createdAt = doc.createdAt || new Date(); doc.updatedAt = doc.updatedAt || doc.createdAt; }
    return !!(await insertRow(M, doc, null, { skipExisting: true }));
  };
  M.populate = async (docs, opts) => {
    const list = Array.isArray(docs) ? docs : [docs];
    await populateDocs(M, list, normalizePopulate([opts]), true);
    return docs;
  };
  M.hydrate = (obj) => hydrate(M, obj);
  M.createCollection = async () => M.$ready();
  M.createIndexes = async () => M.$ready();
  M.ensureIndexes = M.createIndexes;
  M.syncIndexes = M.createIndexes;
  M.init = async () => M.$ready();
  M.collection = {
    name: collectionName,
    collectionName,
    async indexes() {
      await M.$ready();
      const r = await sql('SELECT indexname AS name FROM pg_indexes WHERE tablename = $1', [collectionName]);
      return r.rows;
    },
    async dropIndex(nameOrSpec) {
      const n = typeof nameOrSpec === 'string' ? nameOrSpec : indexName(collectionName, Object.keys(nameOrSpec));
      await sql(`DROP INDEX IF EXISTS ${q(n)}`);
    },
    async countDocuments(f) { return M.countDocuments(f); },
    async drop() { await sql(`DROP TABLE IF EXISTS ${q(collectionName)}`); M._synced = null; },
  };

  for (const [k, fn] of Object.entries(schema.statics)) M[k] = fn;

  state.models[name] = M;
  state.byCollection[collectionName] = M;
  // create its table right away if already connected
  // (only once connected: during a failed connect the connection message already says why)
  if (connection.readyState === 1) M.$ready().catch((e) => console.error(`Table ${collectionName}:`, e.message));
  return M;
}

const api = {
  Schema,
  model,
  get models() { return state.models; },
  modelNames: () => Object.keys(state.models),
  Types: { ObjectId, Mixed: SchemaTypes.Mixed, DocumentArray: DocArray },
  ObjectId,
  isValidObjectId,
  isObjectIdOrHexString: isValidObjectId,
  connect,
  disconnect,
  connection,
  set() { return api; },
  get pool() { return state.pool; },
  query: (text, params) => ensureConnected().then(() => sql(text, params)),
  withTransaction: (fn) => ensureConnected().then(() => withTransaction(fn)),
  /** Create / update every loaded model's table and indexes. */
  async syncAll() {
    await ensureConnected();
    for (const M of Object.values(state.models)) await M.$ready();
  },
  Document,
  Query,
  Aggregate,
  ValidationError,
  Error: { ValidationError },
  pluralize,
};
Schema.Types.ObjectId = SchemaTypes.ObjectId;

module.exports = api;
