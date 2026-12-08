/**
 * Country profiles: currency, tax system and labels of an organization (every country).
 * Built from config/countryData.js + the built-in world data of Node (country and
 * currency names, currency symbols and decimals). Keep in sync with frontend/src/utils/country.js.
 *
 * Profile: { code, name, currency, symbol, locale, decimals, taxName, taxIdLabel, regLabel,
 *            itemCodeLabel, taxRates, defaultTaxRate, splitTax, regionLabel, words, taxKnown }
 * An organization can override taxName / taxIdLabel / taxRates / defaultTaxRate (Tenant.taxSettings).
 */
const { CURRENCIES, TAXES, DETAILS, CURRENCY_WORDS } = require('./countryData');

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const currencyNames = new Intl.DisplayNames(['en'], { type: 'currency' });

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
const wordsOf = (currency) => {
  if (CURRENCY_WORDS[currency]) return CURRENCY_WORDS[currency];
  let name = currency;
  try { name = currencyNames.of(currency) || currency; } catch { /* keep code */ }
  const last = name.split(' ').pop();
  return [/s$/.test(last) ? last : `${last}s`, 'Cents'];
};

function build(code, currency) {
  const tax = TAXES[code];
  const d = DETAILS[code] || {};
  let name = code;
  try { name = regionNames.of(code) || code; } catch { /* keep code */ }
  const symbol = d.symbol || symbolOf(currency);
  return {
    code,
    name,
    currency,
    symbol,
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
    words: d.words || wordsOf(currency),
  };
}

const COUNTRIES = CURRENCIES.map(([code, currency]) => build(code, currency)).sort((a, b) => a.name.localeCompare(b.name));
const BY_CODE = Object.fromEntries(COUNTRIES.map((c) => [c.code, c]));
const DEFAULT_COUNTRY = 'IN';

/** Profile of a country code (unknown / empty -> India), with an organization's own tax settings on top. */
const countryOf = (code, taxSettings) => {
  const base = BY_CODE[String(code || '').toUpperCase()] || BY_CODE[DEFAULT_COUNTRY];
  return applyTaxSettings(base, taxSettings);
};
const isCountry = (code) => !!BY_CODE[String(code || '').toUpperCase()];

/** Organization's own tax name / rates / labels (set by GrowInch) override the country defaults. */
function applyTaxSettings(base, s) {
  if (!s || typeof s !== 'object') return base;
  const rates = Array.isArray(s.taxRates) ? s.taxRates.map(Number).filter((n) => Number.isFinite(n) && n >= 0 && n <= 100) : null;
  return {
    ...base,
    ...(s.taxName ? { taxName: String(s.taxName).slice(0, 30) } : {}),
    ...(s.taxIdLabel ? { taxIdLabel: String(s.taxIdLabel).slice(0, 30) } : {}),
    ...(rates && rates.length ? { taxRates: [...new Set(rates)].sort((a, b) => a - b) } : {}),
    ...(Number.isFinite(Number(s.defaultTaxRate)) && s.defaultTaxRate !== '' && s.defaultTaxRate !== null ? { defaultTaxRate: Number(s.defaultTaxRate) } : {}),
    customTax: true,
  };
}

/** Checks tax settings sent by the super admin. Returns { value } (null = country defaults) or { error }. */
function sanitizeTaxSettings(ts, code) {
  if (!ts) return { value: null };
  const c = countryOf(code);
  const rates = Array.isArray(ts.taxRates) ? ts.taxRates.map(Number) : [];
  if (!rates.length || rates.some((r) => !Number.isFinite(r) || r < 0 || r > 100)) return { error: 'Tax rates must be numbers from 0 to 100' };
  const def = Number(ts.defaultTaxRate);
  if (!Number.isFinite(def) || !rates.includes(def)) return { error: 'The usual rate must be one of the tax rates' };
  return {
    value: {
      taxName: String(ts.taxName || c.taxName).trim().slice(0, 30) || c.taxName,
      taxIdLabel: String(ts.taxIdLabel || c.taxIdLabel).trim().slice(0, 30) || c.taxIdLabel,
      taxRates: [...new Set(rates)].sort((a, b) => a - b),
      defaultTaxRate: def,
    },
  };
}

module.exports = { COUNTRIES, countryOf, isCountry, applyTaxSettings, sanitizeTaxSettings, DEFAULT_COUNTRY };
