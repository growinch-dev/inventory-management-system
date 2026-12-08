/**
 * Schema definitions in the same syntax the models already use
 * (type / required / enum / default / min / max / ref / nested objects / arrays /
 * sub-schemas / hooks / methods / statics / virtuals / indexes / timestamps).
 *
 * Each schema path becomes a typed node; the top-level paths become PostgreSQL
 * columns (see db/index.js).
 */
const { ObjectId, toHex, newId, HEX24 } = require('./objectid');

const Types = {
  ObjectId: function ObjectIdType() {},
  Mixed: function MixedType() {},
};

const isPOJO = (v) => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;

const typeName = (t) => {
  if (t === String || t === 'String' || t === 'string') return 'String';
  if (t === Number || t === 'Number' || t === 'number') return 'Number';
  if (t === Date || t === 'Date' || t === 'date') return 'Date';
  if (t === Boolean || t === 'Boolean' || t === 'boolean') return 'Boolean';
  if (t === Types.ObjectId || t === ObjectId || t === 'ObjectId') return 'ObjectId';
  if (t === Types.Mixed || t === Object || t === 'Mixed' || t === Buffer || t === Map) return 'Mixed';
  return null;
};

// ---------------------------------------------------------------------------
// Errors (shaped like Mongoose's, so the existing error handler keeps working)
// ---------------------------------------------------------------------------
class ValidationError extends Error {
  constructor(modelName, errors) {
    const parts = Object.entries(errors).map(([p, e]) => `${p}: ${e.message}`);
    super(`${modelName} validation failed: ${parts.join(', ')}`);
    this.name = 'ValidationError';
    this.errors = errors;
  }
}
const castError = (path, value, kind) => {
  const err = new Error(`Cast to ${kind} failed for value "${typeof value === 'object' ? JSON.stringify(value) : value}" at path "${path}"`);
  err.name = 'CastError';
  err.path = path;
  err.value = value;
  err.kind = kind;
  return err;
};

// ---------------------------------------------------------------------------
// Arrays of sub-documents: keep Mongoose's `.id(x)` helper
// ---------------------------------------------------------------------------
class DocArray extends Array {
  id(x) {
    const hex = toHex(x);
    return this.find((d) => d && toHex(d._id) === hex) || null;
  }
}
// sub-documents are plain objects with non-enumerable helpers
const addSubdocHelpers = (obj) => {
  if (!obj || typeof obj !== 'object' || obj.toObject) return obj;
  Object.defineProperty(obj, 'toObject', { value() { return JSON.parse(JSON.stringify(this)); }, enumerable: false });
  Object.defineProperty(obj, 'toJSON', { value() { const o = {}; for (const k of Object.keys(this)) o[k] = this[k]; return o; }, enumerable: false });
  if (obj._id !== undefined) Object.defineProperty(obj, 'id', { get() { return toHex(this._id); }, enumerable: false, configurable: true });
  return obj;
};

class Schema {
  constructor(definition = {}, options = {}) {
    this.definition = definition;
    this.options = { _id: true, ...options };
    this.tree = {}; // path -> node
    this.hooks = { pre: {}, post: {} };
    this.methods = {};
    this.statics = {};
    this.virtuals = {};
    this.indexes = [];
    this.idType = 'ObjectId';
    for (const [key, def] of Object.entries(definition)) {
      if (key === '_id') {
        // custom primary key (e.g. a String key)
        const t = typeName(isPOJO(def) ? def.type : def);
        if (t) this.idType = t;
        continue;
      }
      this.tree[key] = parseNode(def, key);
      const opts = this.tree[key].opts || {};
      if (opts.unique) this.indexes.push([{ [key]: 1 }, { unique: true }]);
      else if (opts.index) this.indexes.push([{ [key]: 1 }, {}]);
    }
    if (options.timestamps) {
      this.tree.createdAt = { kind: 'scalar', type: 'Date', opts: {} };
      this.tree.updatedAt = { kind: 'scalar', type: 'Date', opts: {} };
    }
  }

  pre(name, fn) { (this.hooks.pre[name] ||= []).push(fn); return this; }
  post(name, fn) { (this.hooks.post[name] ||= []).push(fn); return this; }
  method(name, fn) { if (typeof name === 'object') Object.assign(this.methods, name); else this.methods[name] = fn; return this; }
  static(name, fn) { if (typeof name === 'object') Object.assign(this.statics, name); else this.statics[name] = fn; return this; }
  index(fields, options = {}) { this.indexes.push([fields, options]); return this; }
  set(key, value) { this.options[key] = value; return this; }
  get(key) { return this.options[key]; }
  add(obj) {
    for (const [k, def] of Object.entries(obj)) this.tree[k] = parseNode(def, k);
    return this;
  }
  path(p) { return nodeAt(this.tree, p.split('.')); }
  virtual(name) {
    const v = (this.virtuals[name] ||= { get: null, set: null });
    const api = {
      get: (fn) => { v.get = fn; return api; },
      set: (fn) => { v.set = fn; return api; },
    };
    return api;
  }
}
Schema.Types = Types;

// ---------------------------------------------------------------------------
// Definition -> node
//   { kind: 'scalar', type: 'String'|'Number'|'Date'|'Boolean'|'ObjectId'|'Mixed', opts }
//   { kind: 'nested', children: { key: node } }
//   { kind: 'array', of: node, opts }
//   { kind: 'subdoc', schema }            (single nested sub-schema)
// ---------------------------------------------------------------------------
function parseNode(def, pathName) {
  if (def instanceof Schema) return { kind: 'subdoc', schema: def, opts: {} };
  if (Array.isArray(def)) return { kind: 'array', of: parseArrayItem(def[0], pathName), opts: {} };
  const t = typeName(def);
  if (t) return { kind: 'scalar', type: t, opts: {} };

  if (isPOJO(def)) {
    const hasType = Object.prototype.hasOwnProperty.call(def, 'type');
    // `{ type: { type: String } }` = nested object that has a field called "type"
    const typeIsField = hasType && isPOJO(def.type) && Object.prototype.hasOwnProperty.call(def.type, 'type');
    if (hasType && !typeIsField) {
      const { type, ...opts } = def;
      if (type instanceof Schema) return { kind: 'subdoc', schema: type, opts };
      if (Array.isArray(type)) return { kind: 'array', of: parseArrayItem(type[0], pathName), opts };
      if (isPOJO(type)) return Object.keys(type).length ? { ...parseNode(type, pathName), opts } : { kind: 'scalar', type: 'Mixed', opts };
      const tn = typeName(type);
      if (!tn) throw new Error(`Unsupported schema type at "${pathName}"`);
      return { kind: 'scalar', type: tn, opts };
    }
    if (Object.keys(def).length === 0) return { kind: 'scalar', type: 'Mixed', opts: {} };
    const children = {};
    for (const [k, v] of Object.entries(def)) children[k] = parseNode(v, `${pathName}.${k}`);
    return { kind: 'nested', children, opts: {} };
  }
  throw new Error(`Unsupported schema definition at "${pathName}"`);
}

function parseArrayItem(item, pathName) {
  if (item === undefined) return { kind: 'scalar', type: 'Mixed', opts: {} };
  if (item instanceof Schema) return { kind: 'subdoc', schema: item, opts: {}, inArray: true };
  if (isPOJO(item) && !Object.prototype.hasOwnProperty.call(item, 'type')) {
    // array of inline objects = array of sub-documents (each gets an _id)
    return { kind: 'subdoc', schema: new Schema(item), opts: {}, inArray: true };
  }
  if (isPOJO(item) && isPOJO(item.type) && Object.prototype.hasOwnProperty.call(item.type, 'type')) {
    return { kind: 'subdoc', schema: new Schema(item), opts: {}, inArray: true };
  }
  const node = parseNode(item, `${pathName}.$`);
  if (node.kind === 'nested') return { kind: 'subdoc', schema: new Schema(item), opts: {}, inArray: true };
  return node;
}

/** Node at a dotted path (passes through arrays and sub-documents); null if unknown. */
function nodeAt(tree, segs) {
  let node = { kind: 'nested', children: tree };
  for (const seg of segs) {
    while (node && node.kind === 'array') node = node.of;
    if (!node) return null;
    if (/^\d+$/.test(seg) && node.kind !== 'nested' && node.kind !== 'subdoc') continue;
    const children = node.kind === 'subdoc' ? node.schema.tree : node.kind === 'nested' ? node.children : null;
    if (!children) return node.kind === 'scalar' && node.type === 'Mixed' ? node : null;
    if (seg === '_id' && node.kind === 'subdoc') { node = { kind: 'scalar', type: 'ObjectId', opts: {} }; continue; }
    node = children[seg];
    if (!node) return null;
  }
  return node;
}

// ---------------------------------------------------------------------------
// Casting (value -> stored type) and defaults
// ---------------------------------------------------------------------------
function castScalar(type, value, opts, path) {
  if (value === null || value === undefined) return value;
  switch (type) {
    case 'String': {
      if (typeof value === 'object' && !(value instanceof String) && !(value instanceof ObjectId)) {
        if (value._id !== undefined) value = toHex(value._id);
        else throw castError(path, value, 'string');
      }
      let s = String(value);
      if (opts.trim) s = s.trim();
      if (opts.lowercase) s = s.toLowerCase();
      if (opts.uppercase) s = s.toUpperCase();
      return s;
    }
    case 'Number': {
      if (value === '') return null;
      if (typeof value === 'number') {
        if (Number.isNaN(value)) throw castError(path, value, 'Number');
        return value;
      }
      if (typeof value === 'boolean') return value ? 1 : 0;
      const n = Number(value);
      if (Number.isNaN(n) || (typeof value === 'object' && !(value instanceof Number) && !(value instanceof String))) throw castError(path, value, 'Number');
      return n;
    }
    case 'Date': {
      if (value === '') return null;
      const d = value instanceof Date ? new Date(value.getTime()) : new Date(value);
      if (Number.isNaN(d.getTime())) throw castError(path, value, 'Date');
      return d;
    }
    case 'Boolean': {
      if (value === true || value === 'true' || value === 1 || value === '1' || value === 'yes') return true;
      if (value === false || value === 'false' || value === 0 || value === '0' || value === 'no') return false;
      throw castError(path, value, 'Boolean');
    }
    case 'ObjectId': {
      if (value === '') return null;
      const hex = toHex(value);
      if (!HEX24.test(hex)) throw castError(path, value, 'ObjectId');
      return hex.toLowerCase();
    }
    default:
      return value; // Mixed
  }
}

function defaultValue(node) {
  const d = node.opts && node.opts.default;
  if (d === undefined) return undefined;
  const v = typeof d === 'function' ? d() : d;
  return v && typeof v === 'object' && !(v instanceof Date) ? JSON.parse(JSON.stringify(v)) : v;
}

/** A loaded (populated) document sitting where an id is stored. */
const isDocLike = (v) => v !== null && typeof v === 'object' && v.$__ !== undefined;

/**
 * Casts `value` for `node` IN PLACE (objects and arrays keep their identity, so
 * code holding a reference to a sub-document keeps working). With applyDefaults,
 * missing values get defaults and nested objects are always created (as Mongoose).
 * Populated documents in id paths are left as they are.
 */
function castNode(node, value, path, applyDefaults) {
  if (value === undefined && applyDefaults) {
    const d = defaultValue(node);
    if (d !== undefined) value = d;
  }
  switch (node.kind) {
    case 'scalar':
      if (node.type === 'ObjectId' && isDocLike(value)) return value;
      return castScalar(node.type, value, node.opts, path);
    case 'nested': {
      if (value === null) return null;
      if (value === undefined && !applyDefaults) return undefined;
      const obj = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
      for (const [k, child] of Object.entries(node.children)) {
        const v = castNode(child, obj[k], `${path}.${k}`, applyDefaults);
        if (v !== undefined) obj[k] = v;
      }
      return addSubdocHelpers(obj); // nested paths also offer .toObject() like Mongoose
    }
    case 'subdoc': {
      if (value === null || value === undefined) return value;
      return castSubdoc(node.schema, value, path, applyDefaults, node.inArray);
    }
    case 'array': {
      if (value === null) return applyDefaults ? new DocArray() : null;
      if (value === undefined) return applyDefaults ? new DocArray() : undefined;
      const arr = value instanceof DocArray ? value : DocArray.from(Array.isArray(value) ? value : [value]);
      for (let i = 0; i < arr.length; i++) arr[i] = castNode(node.of, arr[i], `${path}.${i}`, true);
      return arr;
    }
    default:
      return value;
  }
}

function castSubdoc(schema, value, path, applyDefaults, inArray) {
  if (typeof value !== 'object' || isDocLike(value)) return value; // an id / populated doc where a sub-document is expected
  if (schema.options._id !== false && inArray !== false) {
    value._id = value._id !== undefined && value._id !== null ? castScalar('ObjectId', value._id, {}, `${path}._id`) : newId();
  }
  for (const [k, child] of Object.entries(schema.tree)) {
    const v = castNode(child, value[k], `${path}.${k}`, applyDefaults);
    if (v !== undefined) value[k] = v;
  }
  return addSubdocHelpers(value);
}

/**
 * The value written to PostgreSQL: only schema fields, populated documents
 * replaced by their ids. (Pure: does not change the document.)
 */
function storeValue(node, value) {
  if (value === undefined || value === null) return value === undefined ? undefined : null;
  switch (node.kind) {
    case 'scalar':
      if (node.type === 'ObjectId') return toHex(isDocLike(value) ? value._id : value);
      if (node.type === 'Mixed') return value;
      return value;
    case 'nested': {
      if (typeof value !== 'object') return null;
      const out = {};
      for (const [k, child] of Object.entries(node.children)) {
        const v = storeValue(child, value[k]);
        if (v !== undefined) out[k] = v;
      }
      return out;
    }
    case 'subdoc': {
      if (typeof value !== 'object') return value;
      if (isDocLike(value)) return toHex(value._id);
      const out = {};
      if (value._id !== undefined) out._id = toHex(value._id);
      for (const [k, child] of Object.entries(node.schema.tree)) {
        const v = storeValue(child, value[k]);
        if (v !== undefined) out[k] = v;
      }
      return out;
    }
    case 'array':
      return (Array.isArray(value) ? value : [value]).map((v) => {
        const s = storeValue(node.of, v);
        return s === undefined ? null : s;
      });
    default:
      return value;
  }
}

/** Casts a whole document's top-level values in place (create / save / hydrate). */
function castDocument(schema, data, applyDefaults) {
  for (const [k, node] of Object.entries(schema.tree)) {
    const v = castNode(node, data[k], k, applyDefaults);
    if (v !== undefined) data[k] = v;
  }
  return data;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------
const msgOf = (spec, fallback, vars) => {
  let m = Array.isArray(spec) ? spec[1] : spec && typeof spec === 'object' && spec.message ? spec.message : null;
  if (typeof m === 'function') m = m(vars);
  m = m || fallback;
  return String(m).replace(/\{PATH\}/g, vars.path).replace(/\{VALUE\}/g, vars.value);
};
const isEmpty = (v) => v === undefined || v === null || v === '';

async function validateNode(node, value, path, errors, doc, onlyPaths) {
  const opts = node.opts || {};
  const want = !onlyPaths || onlyPaths.some((p) => path === p || path.startsWith(p + '.') || p.startsWith(path + '.'));
  if (want) {
    // required
    let required = opts.required;
    if (Array.isArray(required)) required = required[0];
    if (typeof required === 'function') required = required.call(doc);
    if (required && node.kind !== 'array' && isEmpty(value)) {
      errors[path] = { message: msgOf(opts.required, `Path \`${path}\` is required.`, { path, value }), kind: 'required', path, value };
      return;
    }
    if (!isEmpty(value) && node.kind === 'scalar') {
      const vars = { path, value };
      const fail = (kind, spec, fallback) => { errors[path] = { message: msgOf(spec, fallback, vars), kind, path, value }; };
      if (opts.enum) {
        const values = Array.isArray(opts.enum) ? opts.enum : opts.enum.values || [];
        if (!values.includes(value)) return fail('enum', opts.enum.message ? opts.enum : null, `\`${value}\` is not a valid enum value for path \`${path}\`.`);
      }
      if (opts.min !== undefined && node.type === 'Number') {
        const min = Array.isArray(opts.min) ? opts.min[0] : opts.min;
        if (value < min) return fail('min', opts.min, `Path \`${path}\` (${value}) is less than minimum allowed value (${min}).`);
      }
      if (opts.max !== undefined && node.type === 'Number') {
        const max = Array.isArray(opts.max) ? opts.max[0] : opts.max;
        if (value > max) return fail('max', opts.max, `Path \`${path}\` (${value}) is more than maximum allowed value (${max}).`);
      }
      const minL = opts.minlength ?? opts.minLength;
      if (minL !== undefined && typeof value === 'string') {
        const n = Array.isArray(minL) ? minL[0] : minL;
        if (value.length < n) return fail('minlength', minL, `Path \`${path}\` (\`${value}\`) is shorter than the minimum allowed length (${n}).`);
      }
      const maxL = opts.maxlength ?? opts.maxLength;
      if (maxL !== undefined && typeof value === 'string') {
        const n = Array.isArray(maxL) ? maxL[0] : maxL;
        if (value.length > n) return fail('maxlength', maxL, `Path \`${path}\` (\`${value}\`) is longer than the maximum allowed length (${n}).`);
      }
      if (opts.match && typeof value === 'string') {
        const re = Array.isArray(opts.match) ? opts.match[0] : opts.match;
        if (!re.test(value)) return fail('regexp', opts.match, `Path \`${path}\` is invalid (${value}).`);
      }
    }
    if (opts.validate && !isEmpty(value)) {
      const list = Array.isArray(opts.validate) && typeof opts.validate[0] !== 'function' ? opts.validate : [opts.validate];
      for (const v of list) {
        const fn = typeof v === 'function' ? v : Array.isArray(v) ? v[0] : v.validator;
        const spec = typeof v === 'function' ? null : Array.isArray(v) ? v : v;
        const ok = await fn.call(doc, value);
        if (ok === false) {
          errors[path] = { message: msgOf(spec, `Validator failed for path \`${path}\` with value \`${value}\``, { path, value }), kind: 'user defined', path, value };
          return;
        }
      }
    }
  }
  // children
  if (value && typeof value === 'object') {
    if (node.kind === 'nested') {
      for (const [k, child] of Object.entries(node.children)) await validateNode(child, value[k], `${path}.${k}`, errors, doc, onlyPaths);
    } else if (node.kind === 'subdoc') {
      for (const [k, child] of Object.entries(node.schema.tree)) await validateNode(child, value[k], `${path}.${k}`, errors, value, onlyPaths);
    } else if (node.kind === 'array' && Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) await validateNode(node.of, value[i], `${path}.${i}`, errors, doc, onlyPaths && [path]);
    }
  }
}

async function validateDocument(schema, doc, modelName, onlyPaths) {
  const errors = {};
  for (const [k, node] of Object.entries(schema.tree)) await validateNode(node, doc[k], k, errors, doc, onlyPaths);
  if (Object.keys(errors).length) throw new ValidationError(modelName, errors);
}

module.exports = {
  Schema,
  Types,
  DocArray,
  ValidationError,
  castError,
  castNode,
  castScalar,
  castDocument,
  storeValue,
  isDocLike,
  validateDocument,
  nodeAt,
  isPOJO,
  addSubdocHelpers,
};
