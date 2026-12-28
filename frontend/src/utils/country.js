// Country profiles of an organization: currency, tax system, labels, number / date format.
// Every country: built from ./countryData.js (copy of the backend's) + the browser's built-in
// world data (country / currency names, symbols, decimals). Same rules as backend/src/config/countries.js.
//
// The current organization's country is set by the app layout (setCurrentCountry) and read
// everywhere through the small helpers below (money(), cur(), loc(), taxName() ...).
import { CURRENCIES, TAXES, DETAILS, CURRENCY_WORDS } from './countryData.js';

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const symbolOf = (currency) => {
  try {
    const parts = new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).formatToParts(1);
    const s = parts.find((p) => p.type === 'currency')?.value;
    return s && s !== currency ? s : currency;
  } catch { return currency; }
};
const decimalsOf = (currency) => {
  try { return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits; } catch { return 2; }
};
const localeOf = (code) => {
  try { return Intl.NumberFormat.supportedLocalesOf([`en-${code}`]).length ? `en-${code}` : 'en'; } catch { return 'en'; }
};

function build(code, currency) {
  const tax = TAXES[code];
  const d = DETAILS[code] || {};
  let name = code;
  try { name = regionNames.of(code) || code; } catch { /* keep code */ }
  return {
    code,
    name,
    currency,
    symbol: d.symbol || symbolOf(currency),
    locale: d.locale || localeOf(code),
    decimals: decimalsOf(currency),
    taxName: tax ? tax[0] : 'Tax',
    taxRates: tax ? tax[1] : [0],
    defaultTaxRate: tax ? tax[2] : 0,
    taxIdLabel: tax ? tax[3] : 'Tax ID',
    taxKnown: !!tax,
    regLabel: d.regLabel || 'Reg. No.',
    itemCodeLabel: d.itemCodeLabel || 'HS Code',
    regionLabel: d.regionLabel || 'State / Region',
    splitTax: !!d.splitTax,
    words: d.words || CURRENCY_WORDS[currency],
  };
}

export const COUNTRIES = CURRENCIES.map(([code, currency]) => build(code, currency)).sort((a, b) => a.name.localeCompare(b.name));
const BY_CODE = Object.fromEntries(COUNTRIES.map((c) => [c.code, c]));

/** The organization's own tax settings (set by GrowInch) on top of the country defaults. */
export const applyTaxSettings = (base, s) => {
  if (!s || typeof s !== 'object') return base;
  const rates = Array.isArray(s.taxRates) ? s.taxRates.map(Number).filter((n) => Number.isFinite(n) && n >= 0 && n <= 100) : null;
  return {
    ...base,
    ...(s.taxName ? { taxName: s.taxName } : {}),
    ...(s.taxIdLabel ? { taxIdLabel: s.taxIdLabel } : {}),
    ...(rates && rates.length ? { taxRates: [...new Set(rates)].sort((a, b) => a - b) } : {}),
    ...(s.defaultTaxRate !== undefined && s.defaultTaxRate !== null && s.defaultTaxRate !== '' ? { defaultTaxRate: Number(s.defaultTaxRate) } : {}),
    customTax: true,
  };
};
export const countryOf = (code, taxSettings) => applyTaxSettings(BY_CODE[String(code || '').toUpperCase()] || BY_CODE.IN, taxSettings);

let current = countryOf('IN');
/** Called with the signed-in organization's country code (and its own tax settings). */
export const setCurrentCountry = (code, taxSettings) => { current = countryOf(code, taxSettings); };
export const country = () => current;

/** Currency symbol, e.g. ₹, AED, $, £, € */
export const cur = () => current.symbol;
/** Symbol written in front of an amount: "₹" / "$" / "AED " (letter codes get a space) */
export const curAmt = () => (/^[A-Z]{2,3}$/.test(current.symbol) ? current.symbol + ' ' : current.symbol);
/** For PDFs (standard fonts only have basic characters): "Rs. ", "$", "AED ", "EUR " */
export const curPdf = () => (/^[ -~]+$/.test(current.symbol) ? curAmt() : current.code === 'IN' ? 'Rs. ' : current.currency + ' ');
/** Locale for numbers and dates, e.g. en-IN, en-AE */
export const loc = () => current.locale;
/** ISO currency code, e.g. INR, AED */
export const currencyCode = () => current.currency;
export const taxName = () => current.taxName;
export const taxIdLabel = () => current.taxIdLabel;
export const regLabel = () => current.regLabel;
export const itemCodeLabel = () => current.itemCodeLabel;
export const regionLabel = () => current.regionLabel;
export const taxRates = () => current.taxRates;
export const defaultTaxRate = () => current.defaultTaxRate;
/** UPI and e-way bills exist only in India */
export const isIndia = () => current.code === 'IN';
/** What the postal code is called there; UAE addresses use a P.O. Box instead */
export const postalLabel = () => ({ IN: 'Pincode', AE: 'P.O. Box', US: 'ZIP code' }[current.code] || 'Postal code');
export const splitTax = () => !!current.splitTax;
/** [{ value, label: '5%' }] - the organization's rates, plus `extra` (e.g. a product's own rate) */
export const taxRateOptions = (extra) => [...new Set([...current.taxRates, ...(extra !== undefined && extra !== null && extra !== '' ? [Number(extra)] : [])])]
  .sort((a, b) => a - b).map((r) => ({ value: r, label: `${r}%` }));

const spaced = (s) => /^[A-Z]{2,3}$/.test(s); // "AED 1,000" but "₹1,000"
const withSymbol = (n) => (spaced(current.symbol) ? current.symbol + ' ' + n : current.symbol + n);

/** "₹1,23,456.5" / "AED 123,456.5" / "€1,234.5" */
export const money = (amount, { decimals } = {}) => {
  const max = decimals ?? current.decimals ?? 2;
  const n = Number(amount || 0).toLocaleString(current.locale, { minimumFractionDigits: decimals ?? 0, maximumFractionDigits: max });
  return withSymbol(n);
};

/** A price with all its decimals, the same everywhere: "AED 25.50", "₹1,200.00" */
export const price = (amount) => money(amount, { decimals: current.decimals ?? 2 });

/** Short amounts for charts: India 1.2L / 3.4Cr, elsewhere 1.2K / 3.4M */
export const shortMoney = (v) => {
  const n = Number(v) || 0;
  const a = Math.abs(n);
  if (current.code === 'IN') {
    if (a >= 1e7) return withSymbol((n / 1e7).toFixed(1) + 'Cr');
    if (a >= 1e5) return withSymbol((n / 1e5).toFixed(1) + 'L');
  } else {
    if (a >= 1e9) return withSymbol((n / 1e9).toFixed(1) + 'B');
    if (a >= 1e6) return withSymbol((n / 1e6).toFixed(1) + 'M');
  }
  if (a >= 1e3) return withSymbol((n / 1e3).toFixed(0) + 'K');
  return withSymbol(String(Math.round(n)));
};

/** Amount in another organization's currency (super admin lists) */
export const moneyIn = (code, amount) => {
  const k = countryOf(code);
  const n = Number(amount || 0).toLocaleString(k.locale, { maximumFractionDigits: k.decimals ?? 2 });
  return /^[A-Z]{2,3}$/.test(k.symbol) ? k.symbol + ' ' + n : k.symbol + n;
};
