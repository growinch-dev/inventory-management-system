/**
 * The next free document number, e.g. "INV/2026-12/0004". `count` is how many there are already; after one was
 * deleted that number can still be taken, so this goes on until a free one is found.
 */
module.exports = async function nextNumber(doc, field, prefix, count) {
  for (let n = count + 1; ; n++) {
    const number = `${prefix}${String(n).padStart(4, '0')}`;
    if (!(await doc.constructor.exists({ tenant: doc.tenant, [field]: number }))) return number;
  }
};
