/**
 * Totals of orders and invoices while they are typed: discount first, then tax on what is left, every amount
 * rounded to the decimals of the currency. Keep in step with backend/src/utils/amounts.js.
 */
import { country } from './country';

export const round = (value) => {
  const factor = 10 ** (country().decimals ?? 2);
  return Math.round((Number(value) || 0) * factor + 1e-6) / factor;
};

/** lines: [{ quantity, rate, taxRate }], numbers or text from an input box */
export function documentTotals(lines, { discountType, discountValue, shippingCharges } = {}) {
  const gross = lines.map((line) => round((Number(line.quantity) || 0) * (Number(line.rate) || 0)));
  const subtotal = round(gross.reduce((sum, amount) => sum + amount, 0));
  const value = Math.max(0, Number(discountValue) || 0);
  const discountAmount = Math.min(subtotal, round(discountType === 'fixed' ? value : (subtotal * Math.min(value, 100)) / 100));
  const share = subtotal > 0 ? (subtotal - discountAmount) / subtotal : 0;
  const totalTax = round(lines.reduce((sum, line, i) => sum + round((round(gross[i] * share) * (Number(line.taxRate) || 0)) / 100), 0));
  const grandTotal = round(subtotal - discountAmount + totalTax + (Number(shippingCharges) || 0));
  return { subtotal, discountAmount, totalTax, grandTotal };
}

/** Why this discount is not possible, or '' */
export function discountError({ discountType, discountValue }, subtotal) {
  const value = Number(discountValue) || 0;
  if (value < 0) return 'Discount cannot be negative';
  if (discountType !== 'fixed' && value > 100) return 'Discount cannot be more than 100%';
  if (discountType === 'fixed' && value > subtotal) return 'Discount cannot be more than the subtotal';
  return '';
}

export const isWholeQuantity = (value) => Number.isInteger(Number(value)) && Number(value) >= 1;
export const WHOLE_QUANTITY = 'Quantity must be a whole number above 0';
