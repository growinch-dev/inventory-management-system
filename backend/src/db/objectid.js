/**
 * 24-character hex record ids (same format as MongoDB ObjectIds), so ids from an
 * old MongoDB database keep working after moving the data to PostgreSQL.
 * Layout: 4-byte time + 5 random bytes + 3-byte counter -> roughly time-ordered.
 */
const crypto = require('crypto');

const RANDOM = crypto.randomBytes(5).toString('hex');
let counter = crypto.randomBytes(3).readUIntBE(0, 3);
const HEX24 = /^[0-9a-f]{24}$/i;

const newId = () => {
  counter = (counter + 1) % 0xffffff;
  const time = Math.floor(Date.now() / 1000).toString(16).padStart(8, '0');
  return (time + RANDOM + counter.toString(16).padStart(6, '0')).toLowerCase();
};

/** Hex string of an id-like value (string, ObjectId, populated document), or null. */
const toHex = (v) => {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') return v;
  if (v instanceof ObjectId) return v.hex;
  if (v instanceof String) return v.valueOf();
  if (typeof v === 'object' && v._id !== undefined && v._id !== v) return toHex(v._id);
  return String(v);
};

/**
 * Works with and without `new`, like mongoose.Types.ObjectId:
 *   new ObjectId()        -> fresh id
 *   new ObjectId(hex)     -> wraps an existing id
 * Instances behave like the hex string (toString / toJSON / valueOf / equals).
 */
function ObjectId(value) {
  if (!(this instanceof ObjectId)) return new ObjectId(value);
  const hex = value === undefined || value === null ? newId() : toHex(value);
  if (!HEX24.test(hex)) {
    const err = new Error(`Cast to ObjectId failed for value "${hex}"`);
    err.name = 'CastError';
    err.kind = 'ObjectId';
    err.value = value;
    throw err;
  }
  Object.defineProperty(this, 'hex', { value: hex.toLowerCase(), enumerable: false });
}
ObjectId.prototype.toString = function toString() { return this.hex; };
ObjectId.prototype.toHexString = ObjectId.prototype.toString;
ObjectId.prototype.toJSON = ObjectId.prototype.toString;
ObjectId.prototype.valueOf = ObjectId.prototype.toString;
ObjectId.prototype.equals = function equals(other) { return toHex(other) === this.hex; };
ObjectId.prototype[Symbol.toPrimitive] = function toPrimitive() { return this.hex; };
ObjectId.isValid = (v) => {
  if (v instanceof ObjectId) return true;
  return typeof v === 'string' && HEX24.test(v);
};
ObjectId.generate = newId;

const isValidObjectId = (v) => ObjectId.isValid(toHex(v));

module.exports = { ObjectId, newId, toHex, isValidObjectId, HEX24 };
