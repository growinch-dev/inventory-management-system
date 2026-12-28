/**
 * Where a product's stock is.
 *
 * product.quantity        everything there is (sales, purchases and production change only this)
 * product.warehouseRef    the product's own warehouse
 * product.warehouseStock  the part of the stock that transfers put in other warehouses
 *
 * The own warehouse holds the rest: quantity - warehouseStock. When more is sold than the own warehouse
 * holds, the other warehouses give the difference, so the parts always add up to the quantity.
 */
const idOf = (ref) => String((ref && ref._id) || ref || '');

/** No warehouse chosen yet: location.warehouse still has its default text. */
const isHomeless = (product) => !idOf(product.warehouseRef)
  && (!product.location?.warehouse || product.location.warehouse === 'Main');

const isHome = (product, warehouse) => {
  const ref = idOf(product.warehouseRef);
  return ref ? ref === idOf(warehouse) : product.location?.warehouse === warehouse.name;
};

/** { home, others: [{ warehouse: id, quantity }] } */
function splitStock(product) {
  const own = idOf(product.warehouseRef);
  let left = Math.max(0, Number(product.quantity) || 0);
  const others = [];
  for (const part of product.warehouseStock || []) {
    const warehouse = idOf(part.warehouse);
    const quantity = Math.min(left, Number(part.quantity) || 0);
    if (!warehouse || warehouse === own || quantity <= 0) continue;
    others.push({ warehouse, quantity });
    left -= quantity;
  }
  return { home: left, others };
}

/** Stock of the product in this warehouse. */
function stockIn(product, warehouse) {
  const { home, others } = splitStock(product);
  return (isHome(product, warehouse) ? home : 0)
    + others.filter((o) => o.warehouse === idOf(warehouse)).reduce((sum, o) => sum + o.quantity, 0);
}

/** What a transfer can take from this warehouse: a product without a warehouse may leave from any. */
const availableIn = (product, warehouse) => (
  isHomeless(product) && !isHome(product, warehouse) ? splitStock(product).home : 0
) + stockIn(product, warehouse);

function setHome(product, warehouse) {
  product.warehouseRef = idOf(warehouse);
  product.location = { ...(product.location || {}), warehouse: warehouse.name };
}

/** Takes stock out of one warehouse (check availableIn first). */
function takeFrom(product, warehouse, quantity) {
  if (isHomeless(product)) setHome(product, warehouse);
  const { others } = splitStock(product);
  if (!isHome(product, warehouse)) {
    const part = others.find((o) => o.warehouse === idOf(warehouse));
    if (part) part.quantity -= quantity;
  }
  product.warehouseStock = others.filter((o) => o.quantity > 0);
  product.quantity -= quantity;
}

/** Puts stock into one warehouse. A product whose own warehouse is empty moves there completely. */
function putInto(product, warehouse, quantity) {
  const { home, others } = splitStock(product);
  if (!isHome(product, warehouse)) {
    if (home <= 0) {
      setHome(product, warehouse);
    } else {
      const part = others.find((o) => o.warehouse === idOf(warehouse));
      if (part) part.quantity += quantity;
      else others.push({ warehouse: idOf(warehouse), quantity });
    }
  }
  product.warehouseStock = others.filter((o) => o.warehouse !== idOf(product.warehouseRef));
  product.quantity += quantity;
}

/** After a sale: parts in other warehouses that are gone. Otherwise later stock would be counted there. */
function settleStock(product) {
  if (product.warehouseStock?.length) product.warehouseStock = splitStock(product).others;
}

/** Query part: products that are, or have a part, in this warehouse (check stockIn afterwards). */
const inWarehouse = (warehouse) => ({
  $or: [
    { warehouseRef: warehouse._id },
    { 'location.warehouse': warehouse.name },
    { 'warehouseStock.warehouse': warehouse._id },
  ],
});

module.exports = { splitStock, stockIn, availableIn, takeFrom, putInto, settleStock, inWarehouse, isHomeless, idOf };
