/**
 * MongoDB update operators ($set $unset $inc $mul $min $max $push $addToSet
 * $pull $pop $setOnInsert $rename), applied to a plain document in Node.
 * The row is locked (SELECT ... FOR UPDATE) while this runs, so $inc etc. stay safe
 * under concurrent requests.
 */
const { matches, eq, cmp, getField } = require('./aggregate');
const { isPOJO } = require('./schema');

const isOpUpdate = (u) => u && Object.keys(u).some((k) => k.startsWith('$'));

/** Mongoose: a plain object update means $set (keys starting with $ kept as operators). */
function normalizeUpdate(update) {
  if (!update) return {};
  if (Array.isArray(update)) throw new Error('Update pipelines are not supported');
  const out = {};
  for (const [k, v] of Object.entries(update)) {
    if (k.startsWith('$')) out[k] = { ...(out[k] || {}), ...v };
    else out.$set = { ...(out.$set || {}), [k]: v };
  }
  return out;
}

/** Resolve the positional "$" in a path using the filter (e.g. {'items._id': id} + 'items.$.qty'). */
function resolvePositional(doc, path, filter) {
  if (!path.includes('.$')) return path;
  const [arrPath, rest] = path.split('.$');
  const arr = getField(doc, arrPath.split('.'));
  if (!Array.isArray(arr)) throw new Error(`The positional operator did not find the match needed from the query (${path})`);
  const sub = {};
  for (const [k, v] of Object.entries(filter || {})) {
    if (k.startsWith(arrPath + '.')) sub[k.slice(arrPath.length + 1)] = v;
    else if (k === arrPath && isPOJO(v) && v.$elemMatch) Object.assign(sub, v.$elemMatch);
  }
  const idx = arr.findIndex((el) => (el && typeof el === 'object' ? matches(el, sub) : Object.keys(sub).length === 0));
  if (idx < 0) throw new Error(`The positional operator did not find the match needed from the query (${path})`);
  return `${arrPath}.${idx}${rest}`;
}

function parentOf(doc, path, create) {
  const segs = path.split('.');
  let o = doc;
  for (let i = 0; i < segs.length - 1; i++) {
    const s = segs[i];
    if (o[s] === undefined || o[s] === null || typeof o[s] !== 'object') {
      if (!create) return [null, segs[segs.length - 1]];
      o[s] = /^\d+$/.test(segs[i + 1]) ? [] : {};
    }
    o = o[s];
  }
  return [o, segs[segs.length - 1]];
}
const getPath = (doc, path) => {
  const [p, k] = parentOf(doc, path, false);
  return p ? p[k] : undefined;
};
const setPath = (doc, path, v) => { const [p, k] = parentOf(doc, path, true); p[k] = v; };
const unsetPath = (doc, path) => { const [p, k] = parentOf(doc, path, false); if (p) { if (Array.isArray(p)) p[k] = null; else delete p[k]; } };

/**
 * Applies `update` to `doc` in place.
 * @returns array of touched paths
 */
function applyUpdate(doc, update, { filter, isInsert = false } = {}) {
  const u = normalizeUpdate(update);
  const touched = [];
  for (const [op, fields] of Object.entries(u)) {
    if (op === '$setOnInsert' && !isInsert) continue;
    for (const [rawPath, value] of Object.entries(fields || {})) {
      const path = resolvePositional(doc, rawPath, filter);
      touched.push(path);
      switch (op) {
        case '$set':
        case '$setOnInsert':
          setPath(doc, path, value);
          break;
        case '$unset':
          unsetPath(doc, path);
          break;
        case '$inc': {
          const cur = getPath(doc, path);
          setPath(doc, path, (typeof cur === 'number' ? cur : Number(cur) || 0) + Number(value));
          break;
        }
        case '$mul': {
          const cur = getPath(doc, path);
          setPath(doc, path, (typeof cur === 'number' ? cur : 0) * Number(value));
          break;
        }
        case '$min': case '$max': {
          const cur = getPath(doc, path);
          if (cur === undefined || cur === null || (op === '$min' ? cmp(value, cur) < 0 : cmp(value, cur) > 0)) setPath(doc, path, value);
          break;
        }
        case '$push': case '$addToSet': {
          let arr = getPath(doc, path);
          if (!Array.isArray(arr)) { arr = []; setPath(doc, path, arr); }
          const each = isPOJO(value) && value.$each ? value.$each : [value];
          for (const v of each) {
            if (op === '$addToSet' && arr.some((x) => eq(x, v))) continue;
            if (isPOJO(value) && value.$position !== undefined) arr.splice(value.$position, 0, v);
            else arr.push(v);
          }
          if (isPOJO(value) && value.$slice !== undefined) {
            const s = value.$slice;
            const kept = s < 0 ? arr.slice(s) : arr.slice(0, s);
            arr.splice(0, arr.length, ...kept);
          }
          break;
        }
        case '$pull': {
          const arr = getPath(doc, path);
          if (!Array.isArray(arr)) break;
          const isCond = isPOJO(value);
          const keep = arr.filter((el) => {
            if (!isCond) return !eq(el, value);
            const opsOnly = Object.keys(value).every((k) => k.startsWith('$'));
            if (opsOnly) return !matches({ v: el }, { v: value });
            return !(el && typeof el === 'object' && matches(el, value));
          });
          arr.splice(0, arr.length, ...keep);
          break;
        }
        case '$pullAll': {
          const arr = getPath(doc, path);
          if (Array.isArray(arr)) arr.splice(0, arr.length, ...arr.filter((el) => !value.some((v) => eq(el, v))));
          break;
        }
        case '$pop': {
          const arr = getPath(doc, path);
          if (Array.isArray(arr) && arr.length) { if (Number(value) === -1) arr.shift(); else arr.pop(); }
          break;
        }
        case '$rename': {
          const v = getPath(doc, path);
          unsetPath(doc, path);
          if (v !== undefined) setPath(doc, value, v);
          touched.push(value);
          break;
        }
        case '$currentDate':
          setPath(doc, path, new Date());
          break;
        default:
          throw new Error(`Unsupported update operator ${op}`);
      }
    }
  }
  return touched;
}

/** Equality fields of a filter (used to build the new row of an upsert). */
function equalityFields(filter) {
  const out = {};
  for (const [k, v] of Object.entries(filter || {})) {
    if (k.startsWith('$')) {
      if (k === '$and') (v || []).forEach((f) => Object.assign(out, equalityFields(f)));
      continue;
    }
    if (v instanceof RegExp) continue;
    if (isPOJO(v) && Object.keys(v).some((x) => x.startsWith('$'))) {
      if (v.$eq !== undefined) out[k] = v.$eq;
      continue;
    }
    out[k] = v;
  }
  return out;
}

module.exports = { applyUpdate, normalizeUpdate, equalityFields, isOpUpdate, setPath, getPath };
