/**
 * MongoDB aggregation pipelines, evaluated in Node over rows read from PostgreSQL.
 *
 * Model.aggregate() sends the leading $match stages to PostgreSQL as SQL (so
 * only the needed rows are read) and runs the remaining stages here. Supports
 * the stages and operators this application uses ($match $group $project
 * $addFields $sort $limit $skip $unwind $lookup $facet $count $replaceRoot and
 * the usual expression / accumulator operators).
 */
const { ObjectId, toHex } = require('./objectid');
const { isPOJO } = require('./schema');

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------
const norm = (v) => {
  if (v instanceof ObjectId) return v.hex;
  if (v instanceof String || v instanceof Number || v instanceof Boolean) return v.valueOf();
  return v;
};
const typeRank = (v) => {
  if (v === undefined || v === null) return 0;
  if (typeof v === 'number') return 1;
  if (typeof v === 'string') return 2;
  if (Array.isArray(v)) return 4;
  if (typeof v === 'object' && !(v instanceof Date)) return 3;
  if (typeof v === 'boolean') return 5;
  if (v instanceof Date) return 6;
  return 7;
};
function cmp(a, b) {
  a = norm(a); b = norm(b);
  const ra = typeRank(a); const rb = typeRank(b);
  if (ra !== rb) return ra - rb;
  if (ra === 0) return 0;
  if (a instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === 'number') return a - b;
  if (typeof a === 'boolean') return (a ? 1 : 0) - (b ? 1 : 0);
  if (typeof a === 'string') return a < b ? -1 : a > b ? 1 : 0;
  return JSON.stringify(a) < JSON.stringify(b) ? -1 : JSON.stringify(a) > JSON.stringify(b) ? 1 : 0;
}
const eq = (a, b) => {
  a = norm(a); b = norm(b);
  if ((a === null || a === undefined) && (b === null || b === undefined)) return true;
  if (a instanceof Date || b instanceof Date) {
    const ta = a instanceof Date ? a.getTime() : new Date(a).getTime();
    const tb = b instanceof Date ? b.getTime() : new Date(b).getTime();
    return ta === tb;
  }
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) return JSON.stringify(a) === JSON.stringify(b);
  if (typeof a === 'string' || typeof b === 'string') return a !== null && b !== null && a !== undefined && b !== undefined && String(toHex(a)) === String(toHex(b));
  return a === b;
};
const truthy = (v) => !(v === false || v === null || v === undefined || v === 0);
const keyOf = (v) => JSON.stringify(v, (k, x) => (x instanceof ObjectId ? x.hex : x));

/** Field value for '$a.b' expressions (arrays are mapped like MongoDB). */
function getField(val, segs) {
  if (!segs.length) return val;
  if (val === null || val === undefined) return undefined;
  if (Array.isArray(val)) {
    if (/^\d+$/.test(segs[0])) return getField(val[Number(segs[0])], segs.slice(1));
    return val.map((e) => getField(e, segs)).filter((x) => x !== undefined);
  }
  if (typeof val !== 'object') return undefined;
  return getField(val[segs[0]], segs.slice(1));
}
/** All candidate values of a path for query matching (array elements included). */
function candidates(val, segs) {
  if (!segs.length) return Array.isArray(val) ? [val, ...val] : [val];
  if (val === null || val === undefined) return [undefined];
  if (Array.isArray(val)) {
    if (/^\d+$/.test(segs[0])) return candidates(val[Number(segs[0])], segs.slice(1));
    const out = val.flatMap((e) => (e && typeof e === 'object' ? candidates(e, segs) : []));
    return out.length ? out : [undefined];
  }
  if (typeof val !== 'object') return [undefined];
  return candidates(val[segs[0]], segs.slice(1));
}
const setPath = (obj, path, value) => {
  const segs = path.split('.');
  let o = obj;
  for (let i = 0; i < segs.length - 1; i++) {
    if (!o[segs[i]] || typeof o[segs[i]] !== 'object') o[segs[i]] = {};
    o = o[segs[i]];
  }
  o[segs[segs.length - 1]] = value;
};

// ---------------------------------------------------------------------------
// Expressions
// ---------------------------------------------------------------------------
const num = (v) => (typeof v === 'number' ? v : v instanceof Date ? v.getTime() : v === null || v === undefined ? null : Number(v));
const pad = (n, w = 2) => String(n).padStart(w, '0');
function dateToString(fmt, d) {
  if (!(d instanceof Date)) d = d ? new Date(d) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  return fmt.replace(/%([YmdHMSLjuGVw%])/g, (_, c) => ({
    Y: d.getUTCFullYear(), m: pad(d.getUTCMonth() + 1), d: pad(d.getUTCDate()), H: pad(d.getUTCHours()),
    M: pad(d.getUTCMinutes()), S: pad(d.getUTCSeconds()), L: pad(d.getUTCMilliseconds(), 3),
    j: pad(Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5) + 1, 3),
    u: d.getUTCDay() || 7, w: d.getUTCDay() + 1, '%': '%', G: d.getUTCFullYear(), V: '00',
  }[c]));
}
const toDate = (v) => (v instanceof Date ? v : v === null || v === undefined ? null : new Date(v));

function evalExpr(expr, doc, vars = {}) {
  if (typeof expr === 'string') {
    if (expr.startsWith('$$')) {
      const [name, ...rest] = expr.slice(2).split('.');
      const base = name === 'ROOT' || name === 'CURRENT' ? vars.ROOT ?? doc : vars[name];
      return rest.length ? getField(base, rest) : base;
    }
    if (expr.startsWith('$')) return getField(doc, expr.slice(1).split('.'));
    return expr;
  }
  if (Array.isArray(expr)) return expr.map((e) => evalExpr(e, doc, vars));
  if (expr instanceof Date || expr instanceof ObjectId || !isPOJO(expr)) return norm(expr);
  const keys = Object.keys(expr);
  if (keys.length === 1 && keys[0].startsWith('$')) {
    const op = keys[0];
    const raw = expr[op];
    const args = () => (Array.isArray(raw) ? raw.map((a) => evalExpr(a, doc, vars)) : [evalExpr(raw, doc, vars)]);
    switch (op) {
      case '$literal': return raw;
      case '$sum': {
        const a = args();
        const list = a.length === 1 && Array.isArray(a[0]) ? a[0] : a;
        return list.reduce((s, v) => s + (typeof v === 'number' ? v : 0), 0);
      }
      case '$avg': {
        const a = args();
        const list = (a.length === 1 && Array.isArray(a[0]) ? a[0] : a).filter((v) => typeof v === 'number');
        return list.length ? list.reduce((s, v) => s + v, 0) / list.length : null;
      }
      case '$max': case '$min': {
        const a = args();
        const list = (a.length === 1 && Array.isArray(a[0]) ? a[0] : a).filter((v) => v !== null && v !== undefined);
        if (!list.length) return null;
        return list.reduce((m, v) => ((op === '$max' ? cmp(v, m) > 0 : cmp(v, m) < 0) ? v : m));
      }
      case '$add': {
        const a = args();
        if (a.some((v) => v === null || v === undefined)) return null;
        const date = a.find((v) => v instanceof Date);
        const total = a.reduce((s, v) => s + num(v), 0);
        return date ? new Date(total) : total;
      }
      case '$subtract': {
        const [x, y] = args();
        if (x === null || x === undefined || y === null || y === undefined) return null;
        if (x instanceof Date && !(y instanceof Date)) return new Date(x.getTime() - num(y));
        return num(x) - num(y);
      }
      case '$multiply': {
        const a = args();
        if (a.some((v) => v === null || v === undefined)) return null;
        return a.reduce((p, v) => p * num(v), 1);
      }
      case '$divide': {
        const [x, y] = args();
        if (x === null || x === undefined || y === null || y === undefined) return null;
        if (num(y) === 0) throw new Error("can't $divide by zero");
        return num(x) / num(y);
      }
      case '$mod': { const [x, y] = args(); return num(x) % num(y); }
      case '$abs': { const [x] = args(); return x === null || x === undefined ? null : Math.abs(num(x)); }
      case '$round': { const [x, p = 0] = args(); if (x === null || x === undefined) return null; const f = 10 ** p; return Math.round(num(x) * f) / f; }
      case '$floor': { const [x] = args(); return x === null || x === undefined ? null : Math.floor(num(x)); }
      case '$ceil': { const [x] = args(); return x === null || x === undefined ? null : Math.ceil(num(x)); }
      case '$toString': { const [x] = args(); return x === null || x === undefined ? null : x instanceof Date ? x.toISOString() : String(norm(x)); }
      case '$toDouble': case '$toInt': case '$toDecimal': case '$toLong': { const [x] = args(); return x === null || x === undefined ? null : op === '$toInt' || op === '$toLong' ? Math.trunc(num(x)) : num(x); }
      case '$toDate': { const [x] = args(); return toDate(x); }
      case '$toObjectId': { const [x] = args(); return x === null || x === undefined ? null : toHex(x); }
      case '$concat': { const a = args(); return a.some((v) => v === null || v === undefined) ? null : a.join(''); }
      case '$toLower': { const [x] = args(); return x === null || x === undefined ? '' : String(x).toLowerCase(); }
      case '$toUpper': { const [x] = args(); return x === null || x === undefined ? '' : String(x).toUpperCase(); }
      case '$substr': case '$substrCP': { const [s, i, n] = args(); return s === null || s === undefined ? '' : String(s).substr(i, n); }
      case '$cond': {
        const [c, t, f] = Array.isArray(raw) ? raw : [raw.if, raw.then, raw.else];
        return truthy(evalExpr(c, doc, vars)) ? evalExpr(t, doc, vars) : evalExpr(f, doc, vars);
      }
      case '$ifNull': {
        const list = Array.isArray(raw) ? raw : [raw];
        for (let i = 0; i < list.length - 1; i++) {
          const v = evalExpr(list[i], doc, vars);
          if (v !== null && v !== undefined) return v;
        }
        return evalExpr(list[list.length - 1], doc, vars);
      }
      case '$switch': {
        for (const br of raw.branches || []) if (truthy(evalExpr(br.case, doc, vars))) return evalExpr(br.then, doc, vars);
        return evalExpr(raw.default, doc, vars);
      }
      case '$eq': { const [a, b] = args(); return eq(a, b); }
      case '$ne': { const [a, b] = args(); return !eq(a, b); }
      case '$gt': { const [a, b] = args(); return cmp(a, b) > 0; }
      case '$gte': { const [a, b] = args(); return cmp(a, b) >= 0; }
      case '$lt': { const [a, b] = args(); return cmp(a, b) < 0; }
      case '$lte': { const [a, b] = args(); return cmp(a, b) <= 0; }
      case '$cmp': { const [a, b] = args(); return Math.sign(cmp(a, b)); }
      case '$and': return args().every(truthy);
      case '$or': return args().some(truthy);
      case '$not': return !truthy(args()[0]);
      case '$in': { const [v, arr] = args(); return Array.isArray(arr) && arr.some((x) => eq(x, v)); }
      case '$size': { const [a] = args(); if (!Array.isArray(a)) throw new Error('The argument to $size must be an array'); return a.length; }
      case '$isArray': return Array.isArray(args()[0]);
      case '$arrayElemAt': { const [a, i] = args(); if (!Array.isArray(a)) return null; const idx = i < 0 ? a.length + i : i; return a[idx]; }
      case '$first': { const [a] = args(); return Array.isArray(a) ? a[0] : a; }
      case '$last': { const [a] = args(); return Array.isArray(a) ? a[a.length - 1] : a; }
      case '$concatArrays': { const a = args(); return a.some((x) => x === null || x === undefined) ? null : [].concat(...a); }
      case '$filter': {
        const input = evalExpr(raw.input, doc, vars);
        const as = raw.as || 'this';
        return Array.isArray(input) ? input.filter((e) => truthy(evalExpr(raw.cond, doc, { ...vars, [as]: e }))) : null;
      }
      case '$map': {
        const input = evalExpr(raw.input, doc, vars);
        const as = raw.as || 'this';
        return Array.isArray(input) ? input.map((e) => evalExpr(raw.in, doc, { ...vars, [as]: e })) : null;
      }
      case '$reduce': {
        const input = evalExpr(raw.input, doc, vars);
        let value = evalExpr(raw.initialValue, doc, vars);
        for (const e of input || []) value = evalExpr(raw.in, doc, { ...vars, this: e, value });
        return value;
      }
      case '$year': { const d = toDate(args()[0]); return d ? d.getUTCFullYear() : null; }
      case '$month': { const d = toDate(args()[0]); return d ? d.getUTCMonth() + 1 : null; }
      case '$dayOfMonth': { const d = toDate(args()[0]); return d ? d.getUTCDate() : null; }
      case '$dayOfWeek': { const d = toDate(args()[0]); return d ? d.getUTCDay() + 1 : null; }
      case '$hour': { const d = toDate(args()[0]); return d ? d.getUTCHours() : null; }
      case '$week': { const d = toDate(args()[0]); if (!d) return null; const start = Date.UTC(d.getUTCFullYear(), 0, 1); return Math.floor((d - start) / 6048e5); }
      case '$dateToString': {
        const date = evalExpr(raw.date, doc, vars);
        if (date === null || date === undefined) return raw.onNull !== undefined ? evalExpr(raw.onNull, doc, vars) : null;
        return dateToString(raw.format || '%Y-%m-%dT%H:%M:%S.%LZ', date);
      }
      case '$dateFromString': return toDate(evalExpr(raw.dateString, doc, vars));
      default:
        throw new Error(`Unsupported aggregation operator ${op}`);
    }
  }
  // object literal: evaluate each field
  const out = {};
  for (const [k, v] of Object.entries(expr)) out[k] = evalExpr(v, doc, vars);
  return out;
}

// ---------------------------------------------------------------------------
// Query matching (for $match after the first stages and inside $lookup)
// ---------------------------------------------------------------------------
function valueMatches(values, cond, rawValue) {
  const isOps = isPOJO(cond) && Object.keys(cond).length && Object.keys(cond).every((k) => k.startsWith('$'));
  if (cond instanceof RegExp) return values.some((v) => typeof v === 'string' && cond.test(v));
  if (!isOps) {
    if (cond === null || cond === undefined) return values.some((v) => v === null || v === undefined);
    return values.some((v) => eq(v, cond));
  }
  return Object.entries(cond).every(([op, arg]) => {
    switch (op) {
      case '$eq': return valueMatches(values, arg, rawValue);
      case '$ne': return !valueMatches(values, arg, rawValue);
      case '$gt': return values.some((v) => v !== null && v !== undefined && typeRank(norm(v)) === typeRank(norm(arg)) && cmp(v, arg) > 0);
      case '$gte': return values.some((v) => v !== null && v !== undefined && typeRank(norm(v)) === typeRank(norm(arg)) && cmp(v, arg) >= 0);
      case '$lt': return values.some((v) => v !== null && v !== undefined && typeRank(norm(v)) === typeRank(norm(arg)) && cmp(v, arg) < 0);
      case '$lte': return values.some((v) => v !== null && v !== undefined && typeRank(norm(v)) === typeRank(norm(arg)) && cmp(v, arg) <= 0);
      case '$in': return (arg || []).some((a) => valueMatches(values, a, rawValue));
      case '$nin': return !(arg || []).some((a) => valueMatches(values, a, rawValue));
      case '$exists': return (rawValue !== undefined) === !!arg;
      case '$regex': {
        const re = arg instanceof RegExp ? arg : new RegExp(arg, cond.$options || '');
        return values.some((v) => typeof v === 'string' && re.test(v));
      }
      case '$options': return true;
      case '$not': return !valueMatches(values, arg, rawValue);
      case '$size': return Array.isArray(rawValue) && rawValue.length === arg;
      case '$all': return Array.isArray(rawValue) && (arg || []).every((a) => rawValue.some((v) => eq(v, a)));
      case '$elemMatch': return Array.isArray(rawValue) && rawValue.some((el) => (isPOJO(el) ? matches(el, arg) : valueMatches([el], arg, el)));
      default: throw new Error(`Unsupported query operator ${op}`);
    }
  });
}

function matches(doc, filter, vars = {}) {
  if (!filter) return true;
  return Object.entries(filter).every(([key, cond]) => {
    if (cond === undefined) return true;
    if (key === '$and') return cond.every((f) => matches(doc, f, vars));
    if (key === '$or') return cond.some((f) => matches(doc, f, vars));
    if (key === '$nor') return !cond.some((f) => matches(doc, f, vars));
    if (key === '$expr') return truthy(evalExpr(cond, doc, vars));
    if (key === '$comment') return true;
    const segs = key.split('.');
    const raw = getField(doc, segs);
    return valueMatches(candidates(doc, segs), cond, raw);
  });
}

// ---------------------------------------------------------------------------
// Stages
// ---------------------------------------------------------------------------
function project(doc, spec, vars) {
  const entries = Object.entries(spec);
  const isFlag = (v) => v === 0 || v === 1 || v === true || v === false;
  const inclusion = entries.some(([k, v]) => k !== '_id' && (!isFlag(v) || v === 1 || v === true));
  let out;
  if (inclusion) {
    out = {};
    if (spec._id === undefined || spec._id === 1 || spec._id === true) {
      if (doc._id !== undefined) out._id = doc._id;
    }
    for (const [k, v] of entries) {
      if (k === '_id' && isFlag(v)) continue;
      if (v === 1 || v === true) { const val = getField(doc, k.split('.')); if (val !== undefined) setPath(out, k, val); }
      else if (!isFlag(v)) setPath(out, k, evalExpr(v, doc, vars));
    }
  } else {
    out = { ...doc };
    for (const [k, v] of entries) if (v === 0 || v === false) {
      const segs = k.split('.');
      if (segs.length === 1) delete out[k];
      else { const parent = getField(out, segs.slice(0, -1)); if (parent && typeof parent === 'object') delete parent[segs[segs.length - 1]]; }
    }
  }
  return out;
}

function group(docs, spec, vars) {
  const groups = new Map();
  for (const doc of docs) {
    const id = evalExpr(spec._id === undefined ? null : spec._id, doc, vars);
    const key = keyOf(id ?? null);
    if (!groups.has(key)) groups.set(key, { _id: id ?? null, docs: [] });
    groups.get(key).docs.push(doc);
  }
  const out = [];
  for (const g of groups.values()) {
    const row = { _id: g._id };
    for (const [field, acc] of Object.entries(spec)) {
      if (field === '_id') continue;
      const [op, arg] = Object.entries(acc)[0];
      const vals = () => g.docs.map((d) => evalExpr(arg, d, vars));
      switch (op) {
        case '$sum': row[field] = vals().reduce((s, v) => s + (typeof v === 'number' ? v : 0), 0); break;
        case '$avg': { const n = vals().filter((v) => typeof v === 'number'); row[field] = n.length ? n.reduce((s, v) => s + v, 0) / n.length : null; break; }
        case '$min': case '$max': {
          const n = vals().filter((v) => v !== null && v !== undefined);
          row[field] = n.length ? n.reduce((m, v) => ((op === '$max' ? cmp(v, m) > 0 : cmp(v, m) < 0) ? v : m)) : null;
          break;
        }
        case '$first': row[field] = g.docs.length ? evalExpr(arg, g.docs[0], vars) ?? null : null; break;
        case '$last': row[field] = g.docs.length ? evalExpr(arg, g.docs[g.docs.length - 1], vars) ?? null : null; break;
        case '$push': row[field] = vals().filter((v) => v !== undefined); break;
        case '$addToSet': {
          const seen = new Map();
          for (const v of vals()) if (v !== undefined) seen.set(keyOf(v), v);
          row[field] = [...seen.values()];
          break;
        }
        case '$count': row[field] = g.docs.length; break;
        default: throw new Error(`Unsupported $group accumulator ${op}`);
      }
    }
    out.push(row);
  }
  return out;
}

function sortDocs(docs, spec) {
  const keys = Object.entries(spec).map(([k, d]) => [k.split('.'), d === -1 || d === 'desc' ? -1 : 1]);
  return [...docs].sort((a, b) => {
    for (const [segs, dir] of keys) {
      let va = getField(a, segs);
      let vb = getField(b, segs);
      if (Array.isArray(va)) va = va[0];
      if (Array.isArray(vb)) vb = vb[0];
      const c = cmp(va, vb);
      if (c !== 0) return c * dir;
    }
    return 0;
  });
}

/** Values of `$$var` that a $lookup sub-pipeline compares a field with (to pre-filter). */
function lookupKeys(pipeline) {
  const first = pipeline && pipeline[0] && pipeline[0].$match && pipeline[0].$match.$expr;
  if (!first) return [];
  const list = first.$and || [first];
  return list
    .map((c) => c.$eq)
    .filter((a) => Array.isArray(a) && typeof a[0] === 'string' && typeof a[1] === 'string')
    .map(([x, y]) => (x.startsWith('$$') ? [y, x] : [x, y]))
    .filter(([f, v]) => f.startsWith('$') && !f.startsWith('$$') && v.startsWith('$$'))
    .map(([f, v]) => ({ field: f.slice(1), variable: v.slice(2) }));
}

/**
 * @param docs      input rows (plain objects)
 * @param pipeline  stages
 * @param ctx       { load(collectionName, filter) -> Promise<plain docs> }
 */
async function runPipeline(docs, pipeline, ctx, vars = {}) {
  let cur = docs;
  for (const stage of pipeline) {
    const [name, spec] = Object.entries(stage)[0];
    switch (name) {
      case '$match': cur = cur.filter((d) => matches(d, spec, vars)); break;
      case '$group': cur = group(cur, spec, vars); break;
      case '$project': cur = cur.map((d) => project(d, spec, vars)); break;
      case '$addFields': case '$set':
        cur = cur.map((d) => { const o = { ...d }; for (const [k, v] of Object.entries(spec)) setPath(o, k, evalExpr(v, d, vars)); return o; });
        break;
      case '$unset': {
        const fields = Array.isArray(spec) ? spec : [spec];
        cur = cur.map((d) => { const o = { ...d }; fields.forEach((f) => delete o[f]); return o; });
        break;
      }
      case '$sort': cur = sortDocs(cur, spec); break;
      case '$limit': cur = cur.slice(0, spec); break;
      case '$skip': cur = cur.slice(spec); break;
      case '$count': cur = cur.length ? [{ [spec]: cur.length }] : []; break;
      case '$replaceRoot': case '$replaceWith': {
        const expr = name === '$replaceRoot' ? spec.newRoot : spec;
        cur = cur.map((d) => evalExpr(expr, d, vars));
        break;
      }
      case '$unwind': {
        const opts = typeof spec === 'string' ? { path: spec } : spec;
        const segs = opts.path.replace(/^\$/, '').split('.');
        const out = [];
        for (const d of cur) {
          const arr = getField(d, segs);
          if (Array.isArray(arr) && arr.length) {
            arr.forEach((el, i) => {
              const o = JSON.parse(JSON.stringify(d, (k, x) => (x instanceof ObjectId ? x.hex : x)), reviveDates);
              setPath(o, segs.join('.'), el);
              if (opts.includeArrayIndex) o[opts.includeArrayIndex] = i;
              out.push(o);
            });
          } else if (arr !== undefined && arr !== null && !Array.isArray(arr)) {
            out.push(d);
          } else if (opts.preserveNullAndEmptyArrays) {
            const o = { ...d };
            if (Array.isArray(arr)) delete o[segs[0]];
            out.push(o);
          }
        }
        cur = out;
        break;
      }
      case '$lookup': {
        const as = spec.as;
        if (spec.pipeline) {
          const keys = lookupKeys(spec.pipeline);
          const varsFor = (d) => {
            const v = { ...vars };
            for (const [k, e] of Object.entries(spec.let || {})) v[k] = evalExpr(e, d, vars);
            return v;
          };
          let pool;
          if (keys.length) {
            const k = keys[0];
            const values = [...new Set(cur.map((d) => norm(varsFor(d)[k.variable])).filter((x) => x !== undefined && x !== null).map((x) => (x instanceof Date ? x : String(toHex(x)))))];
            pool = values.length ? await ctx.load(spec.from, { [k.field]: { $in: values } }) : [];
          } else {
            pool = await ctx.load(spec.from, {});
          }
          const out = [];
          for (const d of cur) out.push({ ...d, [as]: await runPipeline(pool, spec.pipeline, ctx, varsFor(d)) });
          cur = out;
        } else {
          const lsegs = spec.localField.split('.');
          const fsegs = spec.foreignField.split('.');
          const localVals = (d) => {
            const v = getField(d, lsegs);
            return (Array.isArray(v) ? v.flat(Infinity) : [v]).filter((x) => x !== undefined && x !== null).map((x) => (typeof x === 'object' && !(x instanceof Date) ? toHex(x) : x));
          };
          const all = [...new Set(cur.flatMap(localVals).map((x) => (x instanceof Date ? x.toISOString() : x)))];
          const pool = all.length ? await ctx.load(spec.from, { [spec.foreignField]: { $in: all } }) : [];
          cur = cur.map((d) => {
            const lv = localVals(d);
            const hits = pool.filter((f) => {
              const fv = getField(f, fsegs);
              const list = Array.isArray(fv) ? fv : [fv];
              return list.some((x) => lv.some((y) => eq(x, y)));
            });
            return { ...d, [as]: hits };
          });
        }
        break;
      }
      case '$facet': {
        const out = {};
        for (const [k, stages] of Object.entries(spec)) out[k] = await runPipeline(cur, stages, ctx, vars);
        cur = [out];
        break;
      }
      case '$sample': cur = [...cur].sort(() => Math.random() - 0.5).slice(0, spec.size); break;
      default:
        throw new Error(`Unsupported aggregation stage ${name}`);
    }
  }
  return cur;
}
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
function reviveDates(k, v) { return typeof v === 'string' && ISO.test(v) ? new Date(v) : v; }

module.exports = { runPipeline, matches, evalExpr, cmp, eq, getField, setPath };
