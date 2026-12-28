/**
 * Totals of orders and invoices: the discount comes off first, then tax is counted on what is left.
 * Every amount is rounded to the decimals of the currency (AED 2, KWD 3, JPY 0).
 * Keep in step with frontend/src/utils/amounts.js.
 */
const round = (value, decimals = 2) => {
  const factor = 10 ** decimals;
  return Math.round((Number(value) || 0) * factor + 1e-6) / factor;
};

/** lines: [{ quantity, rate, taxRate }] → totals, and per line { taxableAmount, taxAmount, totalAmount } */
function documentTotals(lines, { discountType, discountValue, shippingCharges } = {}, decimals = 2) {
  const r = (value) => round(value, decimals);
  const gross = lines.map((line) => r(line.quantity * line.rate));
  const subtotal = r(gross.reduce((sum, amount) => sum + amount, 0));
  const value = Math.max(0, Number(discountValue) || 0);
  const discountAmount = Math.min(subtotal, r(discountType === 'fixed' ? value : (subtotal * Math.min(value, 100)) / 100));
  const share = subtotal > 0 ? (subtotal - discountAmount) / subtotal : 0;
  const items = lines.map((line, i) => {
    const taxableAmount = r(gross[i] * share);
    const taxAmount = r((taxableAmount * (Number(line.taxRate) || 0)) / 100);
    return { taxableAmount, taxAmount, totalAmount: r(taxableAmount + taxAmount) };
  });
  const totalTax = r(items.reduce((sum, item) => sum + item.taxAmount, 0));
  const grandTotal = r(subtotal - discountAmount + totalTax + (Number(shippingCharges) || 0));
  return { items, subtotal, discountAmount, totalTax, grandTotal };
}

/** Why this discount is not possible, or null. */
function discountError({ discountType, discountValue }, subtotal) {
  const value = Number(discountValue) || 0;
  if (value < 0) return 'Discount cannot be negative';
  if (discountType !== 'fixed' && value > 100) return 'Discount cannot be more than 100%';
  if (discountType === 'fixed' && value > subtotal) return 'Discount cannot be more than the subtotal';
  return null;
}

/** India within the state: CGST + SGST. India to another state, and every other country: one tax ("igst"). */
function taxBreakdown(country, totalTax, taxRates, interState = false) {
  const rates = [...new Set(taxRates)];
  const rate = rates.length === 1 ? rates[0] : 0;
  const none = { rate: 0, amount: 0 };
  if (!country.splitTax || interState) return { cgst: none, sgst: none, igst: { rate, amount: totalTax } };
  const half = round(totalTax / 2, country.decimals ?? 2);
  return {
    cgst: { rate: rate / 2, amount: half },
    sgst: { rate: rate / 2, amount: round(totalTax - half, country.decimals ?? 2) },
    igst: none,
  };
}

module.exports = { round, documentTotals, discountError, taxBreakdown };
