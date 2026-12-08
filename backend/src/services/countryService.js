/** Country profile of an organization (cached briefly). */
const { countryOf } = require('../config/countries');

const cache = new Map();
async function countryForTenant(tenantId) {
  const key = String(tenantId || '');
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 60 * 1000) return hit.country;
  const Tenant = require('../models/Tenant');
  const t = key ? await Tenant.findById(key).select('countryCode taxSettings').lean() : null;
  const country = countryOf(t?.countryCode, t?.taxSettings);
  cache.set(key, { at: Date.now(), country });
  return country;
}
const clearCountryCache = () => cache.clear();

/** "AED 1,234.50" / "₹1,234.50" */
const formatMoney = (country, amount) => {
  const n = Number(amount || 0).toLocaleString(country.locale, { minimumFractionDigits: 0, maximumFractionDigits: country.decimals ?? 2 });
  return /^[A-Z]{2,3}$/.test(country.symbol) ? `${country.symbol} ${n}` : `${country.symbol}${n}`;
};

module.exports = { countryForTenant, clearCountryCache, formatMoney };
