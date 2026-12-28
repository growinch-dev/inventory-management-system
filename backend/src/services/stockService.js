const db = require('../db');
const Product = require('../models/Product');
const StockMovement = require('../models/StockMovement');
const { putInto } = require('../utils/stock');
const httpError = require('../utils/httpError');

/**
 * Adds stock (quantity above 0) or takes it out (below 0). The product is locked, so two people cannot take
 * the same units. With a warehouse the stock is added there, otherwise in the product's own warehouse.
 * Returns null when the product is gone or there is not enough.
 */
const changeStock = ({ tenant, product: id, quantity, warehouse }) => db.withTransaction(async () => {
  const product = await Product.findOne({ _id: id, tenant }).forUpdate();
  if (!product || (quantity < 0 && product.quantity < -quantity)) return null;
  const previousQuantity = product.quantity;
  if (warehouse && quantity > 0) putInto(product, warehouse, quantity);
  else product.quantity += quantity;
  await product.save();
  return { product, previousQuantity };
});

/**
 * changeStock for the lines of a document, with the stock movements. Call it inside db.withTransaction():
 * it throws when one line is not possible, and then nothing at all is changed.
 * lines: [{ product, productName, quantity }], sign: 1 adds, -1 takes out
 */
async function moveLines(req, lines, sign, movement) {
  // always in the same order, so two documents cannot wait for each other
  for (const line of [...lines].sort((a, b) => (String(a.product) < String(b.product) ? -1 : 1))) {
    const done = await changeStock({ tenant: req.user.tenant, product: line.product, quantity: sign * line.quantity });
    if (!done) {
      const product = await Product.findOne({ _id: line.product, tenant: req.user.tenant });
      if (!product && sign > 0) continue; // the product was deleted: nowhere to put it back
      throw httpError(400, product
        ? `Insufficient stock for ${line.productName || product.name}. Available: ${product.quantity}, Required: ${line.quantity}`
        : `Product not found: ${line.productName}`);
    }
    await StockMovement.create({
      tenant: req.user.tenant,
      product: line.product,
      type: sign > 0 ? 'in' : 'out',
      quantity: line.quantity,
      previousQuantity: done.previousQuantity,
      newQuantity: done.product.quantity,
      warehouse: done.product.location?.warehouse || 'Main',
      performedBy: req.user.id,
      ...movement,
    });
  }
}

module.exports = { changeStock, moveLines };
