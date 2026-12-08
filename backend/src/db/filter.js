/**
 * MongoDB-style filters / sorts -> PostgreSQL SQL.
 *
 * Top-level scalar fields are real columns. Nested objects and arrays are JSONB
 * columns; conditions on them ("customer.name", "items.product", $elemMatch...)
 * use JSONB operators with MongoDB semantics (a condition on an array field
 * matches when ANY element matches).
 */
const { castScalar, isPOJO } = require('./schema');
const { ObjectId, toHex } = require('./objectid');

const q = (name) => `"${String(name).replace(/"/g, '""')}"`;
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;
const SQLTYPE = { String: 'text', ObjectId: 'text', Number: 'float8', Date: 'timestamptz', Boolean: 'boolean' };

/** Collects bind parameters ($1, $2, ...) and alias names for one statement. */
class Params {
  constructor() { this.values = []; this.aliasN = 0; }
  add(v) { this.values.push(v); return `$${this.values.length}`; }
  alias() { this.aliasN += 1; return `e${this.aliasN}`; }
}

const isOps = (v) => isPOJO(v) && Object.keys(v).length > 0 && Object.keys(v).every((k) => k.startsWith('$'));
const isPlainValue = (v) => !(v instanceof RegExp) && !isOps(v);

/** Guess a type from a JS value (for Mixed / unknown paths). */
function inferType(v) {
  if (v instanceof Date) return 'Date';
  if (typeof v === 'number') return 'Number';
  if (typeof v === 'boolean') return 'Boolean';
  if (v instanceof ObjectId) return 'ObjectId';
  if (Array.isArray(v)) return inferType(v.find((x) => x !== null && x !== undefined));
  return 'String';
}

function castParam(type, v, path) {
  if (v === null || v === undefined) return null;
  if (v instanceof RegExp) return v;
  if (type === 'ObjectId') {
    // ObjectId-typed path queried with a non-id value (e.g. a slug) never matches,
    // but an invalid id is reported like Mongoose (CastError -> 404)
    return castScalar('ObjectId', v, {}, path);
  }
  if (type === 'String') return typeof v === 'object' && !(v instanceof String) && !(v instanceof ObjectId) ? JSON.stringify(v) : String(toHex(v));
  return castScalar(type, v, {}, path);
}

/** Text of a JSONB scalar, converted to the path type (bad values -> NULL, never an error). */
function typedJson(acc, type) {
  const text = `(${acc} #>> '{}')`;
  if (type === 'Number') return `gi_num(${text})`;
  if (type === 'Date') return `gi_ts(${text})`;
  if (type === 'Boolean') return `gi_bool(${text})`;
  return text;
}
const safeArr = (acc) => `COALESCE(CASE WHEN jsonb_typeof(${acc}) = 'array' THEN ${acc} END, '[]'::jsonb)`;

// ---------------------------------------------------------------------------
// Scalar conditions
// ---------------------------------------------------------------------------
function normalizeCond(cond) {
  if (cond instanceof RegExp) return { $regex: cond };
  if (isOps(cond)) return cond;
  return { $eq: cond };
}

function regexSql(expr, re, options, P) {
  const source = re instanceof RegExp ? re.source : String(re);
  const flags = (re instanceof RegExp ? re.flags : '') + (options || '');
  const op = flags.includes('i') ? '~*' : '~';
  return `(${expr})::text ${op} ${P.add(source)}`;
}

function valueCond(expr, type, cond, P, path) {
  const c = normalizeCond(cond);
  const parts = [];
  for (const [op, raw] of Object.entries(c)) {
    const t = type || inferType(raw);
    const st = SQLTYPE[t] || 'text';
    switch (op) {
      case '$eq':
        if (raw === null || raw === undefined) parts.push(`${expr} IS NULL`);
        else if (raw instanceof RegExp) parts.push(regexSql(expr, raw, '', P));
        else if (Array.isArray(raw)) parts.push('FALSE');
        else parts.push(`${expr} = ${P.add(castParam(t, raw, path))}::${st}`);
        break;
      case '$ne':
        if (raw === null || raw === undefined) parts.push(`${expr} IS NOT NULL`);
        else parts.push(`${expr} IS DISTINCT FROM ${P.add(castParam(t, raw, path))}::${st}`);
        break;
      case '$gt': case '$gte': case '$lt': case '$lte': {
        if (raw === null || raw === undefined) { parts.push('FALSE'); break; }
        const sym = { $gt: '>', $gte: '>=', $lt: '<', $lte: '<=' }[op];
        parts.push(`${expr} ${sym} ${P.add(castParam(t, raw, path))}::${st}`);
        break;
      }
      case '$in':
      case '$nin': {
        const list = (Array.isArray(raw) ? raw : [raw]);
        const ors = [];
        const plain = list.filter((v) => v !== null && v !== undefined && !(v instanceof RegExp));
        const tt = type || inferType(plain[0]);
        if (plain.length) ors.push(`${expr} = ANY(${P.add(plain.map((v) => castParam(tt, v, path)))}::${SQLTYPE[tt] || 'text'}[])`);
        if (list.some((v) => v === null || v === undefined)) ors.push(`${expr} IS NULL`);
        list.filter((v) => v instanceof RegExp).forEach((re) => ors.push(regexSql(expr, re, '', P)));
        const inSql = ors.length ? `(${ors.join(' OR ')})` : 'FALSE';
        parts.push(op === '$in' ? inSql : `NOT COALESCE(${inSql}, FALSE)`);
        break;
      }
      case '$exists':
        parts.push(raw ? `${expr} IS NOT NULL` : `${expr} IS NULL`);
        break;
      case '$regex':
        parts.push(`COALESCE(${regexSql(expr, raw, c.$options, P)}, FALSE)`);
        break;
      case '$options':
        break;
      case '$not':
        parts.push(`NOT COALESCE((${valueCond(expr, type, raw, P, path)}), FALSE)`);
        break;
      case '$size':
        parts.push('FALSE');
        break;
      default:
        throw new Error(`Unsupported query operator ${op} at "${path}"`);
    }
  }
  return parts.length ? parts.map((x) => `(${x})`).join(' AND ') : 'TRUE';
}

// ---------------------------------------------------------------------------
// Arrays (JSONB): scalar arrays and arrays of sub-documents
// ---------------------------------------------------------------------------
function arrayCond(acc, itemNode, cond, P, path) {
  const c = normalizeCond(cond);
  const itemType = itemNode && itemNode.kind === 'scalar' && itemNode.type !== 'Mixed' ? itemNode.type : null;
  const parts = [];
  const eachScalar = (sub) => {
    const a = P.alias();
    const t = itemType || inferType(sub && (sub.$eq ?? sub.$gt ?? sub.$gte ?? sub.$lt ?? sub.$lte ?? (sub.$in || [])[0]));
    return `EXISTS (SELECT 1 FROM jsonb_array_elements(${safeArr(acc)}) ${a} WHERE ${valueCond(typedJson(a, t), t, sub, P, path)})`;
  };
  for (const [op, raw] of Object.entries(c)) {
    switch (op) {
      case '$eq':
        if (raw === null || raw === undefined) parts.push(`(${acc} IS NULL OR ${acc} = 'null'::jsonb)`);
        else if (Array.isArray(raw)) parts.push(`${acc} = ${P.add(JSON.stringify(raw.map((v) => (itemType ? castParam(itemType, v, path) : v))))}::jsonb`);
        else if (raw instanceof RegExp) parts.push(eachScalar({ $regex: raw }));
        else if (isPOJO(raw)) parts.push(`${acc} @> ${P.add(JSON.stringify([raw]))}::jsonb`);
        else parts.push(`${acc} @> ${P.add(JSON.stringify([itemType ? castParam(itemType, raw, path) : toHex(raw)]))}::jsonb`);
        break;
      case '$ne':
        parts.push(`NOT COALESCE((${arrayCond(acc, itemNode, { $eq: raw }, P, path)}), FALSE)`);
        break;
      case '$in': case '$nin': {
        const list = Array.isArray(raw) ? raw : [raw];
        const ors = list.map((v) => arrayCond(acc, itemNode, v instanceof RegExp ? { $regex: v } : { $eq: v }, P, path));
        const inSql = ors.length ? `(${ors.join(' OR ')})` : 'FALSE';
        parts.push(op === '$in' ? inSql : `NOT COALESCE(${inSql}, FALSE)`);
        break;
      }
      case '$all': {
        const list = (Array.isArray(raw) ? raw : [raw]).map((v) => (itemType ? castParam(itemType, v, path) : v));
        parts.push(`${acc} @> ${P.add(JSON.stringify(list))}::jsonb`);
        break;
      }
      case '$size':
        parts.push(`jsonb_array_length(${safeArr(acc)}) = ${P.add(Number(raw))}::int`);
        break;
      case '$exists':
        parts.push(raw ? `${acc} IS NOT NULL` : `${acc} IS NULL`);
        break;
      case '$elemMatch': {
        if (itemNode && itemNode.kind === 'subdoc') {
          const a = P.alias();
          const sub = compileFilter({ tree: itemNode.schema.tree, base: a }, raw, P);
          parts.push(`EXISTS (SELECT 1 FROM jsonb_array_elements(${safeArr(acc)}) ${a} WHERE ${sub})`);
        } else {
          parts.push(eachScalar(raw));
        }
        break;
      }
      case '$regex': case '$options':
        if (op === '$regex') parts.push(eachScalar({ $regex: raw, $options: c.$options }));
        break;
      case '$gt': case '$gte': case '$lt': case '$lte':
        parts.push(eachScalar({ [op]: raw }));
        break;
      case '$not':
        parts.push(`NOT COALESCE((${arrayCond(acc, itemNode, raw, P, path)}), FALSE)`);
        break;
      default:
        throw new Error(`Unsupported array query operator ${op} at "${path}"`);
    }
  }
  return parts.length ? parts.map((x) => `(${x})`).join(' AND ') : 'TRUE';
}

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------
const NEGATIVE = (cond) => isOps(cond) && Object.keys(cond).every((k) => k === '$ne' || k === '$nin');
const toPositive = (cond) => {
  const out = {};
  for (const [k, v] of Object.entries(cond)) out[k === '$ne' ? '$eq' : '$in'] = v;
  return out;
};

function leafCond(acc, node, cond, P, path) {
  if (node.kind === 'scalar' && node.type !== 'Mixed') return valueCond(typedJson(acc, node.type), node.type, cond, P, path);
  if (node.kind === 'array') return arrayCond(acc, node.of, cond, P, path);
  // nested / sub-document / Mixed
  const c = normalizeCond(cond);
  if (c.$eq !== undefined && isPOJO(c.$eq)) return `${acc} = ${P.add(JSON.stringify(c.$eq))}::jsonb`;
  if (c.$exists !== undefined && Object.keys(c).length === 1) return c.$exists ? `${acc} IS NOT NULL AND ${acc} <> 'null'::jsonb` : `(${acc} IS NULL OR ${acc} = 'null'::jsonb)`;
  if (c.$elemMatch) return arrayCond(acc, { kind: 'scalar', type: 'Mixed' }, c, P, path);
  const sample = c.$eq ?? c.$ne ?? c.$gt ?? c.$gte ?? c.$lt ?? c.$lte ?? (c.$in || [])[0];
  const t = inferType(sample);
  return valueCond(typedJson(acc, t), t, cond, P, path);
}

function walk(acc, node, segs, cond, P, path) {
  if (!segs.length) return leafCond(acc, node, cond, P, path);
  if (node.kind === 'array') {
    if (/^\d+$/.test(segs[0])) return walk(`(${acc} -> ${Number(segs[0])})`, node.of, segs.slice(1), cond, P, path);
    if (NEGATIVE(cond)) return `NOT COALESCE((${walk(acc, node, segs, toPositive(cond), P, path)}), FALSE)`;
    const a = P.alias();
    return `EXISTS (SELECT 1 FROM jsonb_array_elements(${safeArr(acc)}) ${a} WHERE ${walk(a, node.of, segs, cond, P, path)})`;
  }
  const [seg, ...rest] = segs;
  let child;
  if (node.kind === 'subdoc') child = seg === '_id' ? { kind: 'scalar', type: 'ObjectId', opts: {} } : node.schema.tree[seg];
  else if (node.kind === 'nested') child = node.children[seg];
  else child = { kind: 'scalar', type: 'Mixed', opts: {} }; // Mixed: walk freely
  if (!child) return valueCond('(NULL::text)', null, cond, P, path); // field not in the schema
  return walk(`(${acc} -> ${lit(seg)})`, child, rest, cond, P, path);
}

function pathCond(ctx, path, cond, P) {
  const segs = path.split('.');
  if (ctx.base) {
    if (segs[0] === '_id' && segs.length === 1) return valueCond(`(${ctx.base} ->> '_id')`, 'ObjectId', cond, P, path);
    return walk(ctx.base, { kind: 'nested', children: ctx.tree }, segs, cond, P, path);
  }
  const col = segs[0];
  if (col === '_id' && segs.length === 1) return valueCond(q('_id'), ctx.idType || 'ObjectId', cond, P, path);
  const node = ctx.tree[col];
  if (!node) return valueCond('(NULL::text)', null, cond, P, path);
  if (node.kind === 'scalar' && node.type !== 'Mixed') {
    if (segs.length > 1) return valueCond('(NULL::text)', null, cond, P, path);
    return valueCond(q(col), node.type, cond, P, path);
  }
  return walk(q(col), node, segs.slice(1), cond, P, path);
}

// ---------------------------------------------------------------------------
// $expr (comparisons between fields of the same row)
// ---------------------------------------------------------------------------
function operandSql(ctx, v, P) {
  if (typeof v === 'string' && v.startsWith('$') && !v.startsWith('$$')) {
    const p = v.slice(1);
    const segs = p.split('.');
    const node = ctx.tree[segs[0]];
    if (segs.length === 1 && node && node.kind === 'scalar' && node.type !== 'Mixed') return { sql: q(segs[0]), type: node.type };
    if (segs[0] === '_id') return { sql: q('_id'), type: 'ObjectId' };
    // nested path without arrays
    let acc = q(segs[0]);
    let n = node;
    for (const s of segs.slice(1)) {
      acc = `(${acc} -> ${lit(s)})`;
      n = n && (n.kind === 'nested' ? n.children[s] : n.kind === 'subdoc' ? n.schema.tree[s] : null);
    }
    const t = n && n.kind === 'scalar' ? n.type : 'String';
    return { sql: typedJson(acc, t), type: t };
  }
  const t = inferType(v);
  return { sql: `${P.add(castParam(t, v, 'expr'))}::${SQLTYPE[t]}`, type: t };
}

function compileExpr(ctx, expr, P) {
  const [op, args] = Object.entries(expr)[0] || [];
  if (op === '$and' || op === '$or') return `(${args.map((a) => compileExpr(ctx, a, P)).join(op === '$and' ? ' AND ' : ' OR ')})`;
  if (op === '$not') return `NOT (${compileExpr(ctx, Array.isArray(args) ? args[0] : args, P)})`;
  const sym = { $eq: '=', $ne: 'IS DISTINCT FROM', $gt: '>', $gte: '>=', $lt: '<', $lte: '<=' }[op];
  if (!sym) throw new Error(`Unsupported $expr operator ${op}`);
  const a = operandSql(ctx, args[0], P);
  const b = operandSql(ctx, args[1], P);
  return `COALESCE(${a.sql} ${sym} ${b.sql}, FALSE)`;
}

// ---------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------
/**
 * @param ctx { tree, idType?, base? }  base = SQL alias of a JSONB sub-document (inside $elemMatch)
 */
function compileFilter(ctx, filter, P) {
  if (!filter || typeof filter !== 'object') return 'TRUE';
  const parts = [];
  for (const [key, rawCond] of Object.entries(filter)) {
    const cond = rawCond === undefined ? null : rawCond; // like MongoDB: undefined is sent as null
    if (key === '$and' || key === '$or' || key === '$nor') {
      const subs = (cond || []).map((f) => `(${compileFilter(ctx, f, P)})`);
      if (!subs.length) continue;
      if (key === '$and') parts.push(subs.join(' AND '));
      else if (key === '$or') parts.push(`(${subs.join(' OR ')})`);
      else parts.push(`NOT (${subs.join(' OR ')})`);
    } else if (key === '$expr') {
      parts.push(compileExpr(ctx, cond, P));
    } else if (key === '$comment') {
      continue;
    } else if (key.startsWith('$')) {
      throw new Error(`Unsupported top-level query operator ${key}`);
    } else {
      parts.push(pathCond(ctx, key, cond, P));
    }
  }
  return parts.length ? parts.map((p) => `(${p})`).join(' AND ') : 'TRUE';
}

/** ORDER BY for a Mongo sort spec ({a: 1, b: -1} or 'a -b'). */
function compileSort(tree, sort) {
  if (!sort) return '';
  let spec = sort;
  if (typeof sort === 'string') {
    spec = {};
    for (const tok of sort.split(/\s+/).filter(Boolean)) spec[tok.replace(/^-/, '')] = tok.startsWith('-') ? -1 : 1;
  }
  const parts = [];
  for (const [path, dirRaw] of Object.entries(spec)) {
    const dir = dirRaw === -1 || dirRaw === 'desc' || dirRaw === 'descending' || dirRaw === '-1' ? -1 : 1;
    const segs = path.split('.');
    let expr;
    if (path === '_id') expr = q('_id');
    else {
      const node = tree[segs[0]];
      if (!node) continue;
      if (node.kind === 'scalar' && node.type !== 'Mixed' && segs.length === 1) expr = q(segs[0]);
      else {
        let acc = q(segs[0]);
        let n = node;
        for (const s of segs.slice(1)) {
          acc = `(${acc} -> ${lit(s)})`;
          n = n && (n.kind === 'nested' ? n.children[s] : n.kind === 'subdoc' ? n.schema.tree[s] : null);
        }
        expr = typedJson(acc, n && n.kind === 'scalar' ? n.type : 'String');
      }
    }
    parts.push(`${expr} ${dir === -1 ? 'DESC NULLS LAST' : 'ASC NULLS FIRST'}`);
  }
  return parts.length ? ` ORDER BY ${parts.join(', ')}` : '';
}

module.exports = { compileFilter, compileSort, Params, q, lit, SQLTYPE, inferType };
