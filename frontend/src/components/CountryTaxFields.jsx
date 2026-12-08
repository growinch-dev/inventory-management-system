import { useMemo, useState } from 'react';
import { Search, Check, Globe2, SlidersHorizontal } from 'lucide-react';
import { COUNTRIES, countryOf } from '../utils/country';

/**
 * Country picker (searchable, every country) + the organization's tax settings.
 *   value:    { countryCode, taxSettings: null | { taxName, taxIdLabel, taxRates: [..], defaultTaxRate } }
 *   onChange: (next) => void
 */
const CountryTaxFields = ({ value, onChange, idPrefix = 'ct' }) => {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const code = value.countryCode || 'IN';
  const base = countryOf(code);
  const custom = value.taxSettings;
  const eff = countryOf(code, custom);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const all = s ? COUNTRIES.filter((k) => [k.name, k.code, k.currency].some((x) => x.toLowerCase().includes(s))) : COUNTRIES;
    return all.slice(0, 60);
  }, [q]);

  const pick = (k) => {
    onChange({ countryCode: k.code, taxSettings: null });
    setOpen(false);
    setQ('');
  };
  const setCustom = (patch) => onChange({ ...value, taxSettings: { taxName: eff.taxName, taxIdLabel: eff.taxIdLabel, taxRates: eff.taxRates, defaultTaxRate: eff.defaultTaxRate, ...(custom || {}), ...patch } });
  const [ratesText, setRatesText] = useState((custom?.taxRates || base.taxRates).join(', '));

  return (
    <div className="space-y-4">
      {/* country */}
      <div>
        <span className="label" id={`${idPrefix}-country-label`}>Country *</span>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-labelledby={`${idPrefix}-country-label`}
          className="w-full flex items-center justify-between gap-3 rounded-xl border border-secondary-200 bg-white px-3.5 py-2.5 text-left hover:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-7 w-9 items-center justify-center rounded-md bg-primary-50 font-mono text-xs font-semibold text-primary">{code}</span>
            <span className="truncate font-medium text-secondary">{base.name}</span>
          </span>
          <span className="text-xs text-secondary-500 whitespace-nowrap">{base.currency} · {base.symbol}</span>
        </button>
        {open && (
          <div className="mt-2 rounded-xl border border-secondary-200 bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-secondary-100 px-3 py-2">
              <Search size={16} className="text-secondary-400" aria-hidden="true" />
              <input
                id={`${idPrefix}-country-search`}
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search country, code or currency"
                className="w-full bg-transparent text-sm outline-none"
                aria-label="Search country"
              />
            </div>
            <ul className="max-h-56 overflow-y-auto py-1" role="listbox" aria-label="Countries">
              {list.map((k) => (
                <li key={k.code}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={k.code === code}
                    onClick={() => pick(k)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-secondary-50 ${k.code === code ? 'bg-primary-50' : ''}`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="w-8 font-mono text-xs text-secondary-500">{k.code}</span>
                      <span className="truncate text-secondary">{k.name}</span>
                    </span>
                    <span className="flex items-center gap-2 text-xs text-secondary-500 whitespace-nowrap">
                      {k.taxKnown ? `${k.taxName} ${k.defaultTaxRate}%` : 'set tax'} · {k.currency}
                      {k.code === code && <Check size={14} className="text-primary" />}
                    </span>
                  </button>
                </li>
              ))}
              {list.length === 0 && <li className="px-3 py-3 text-sm text-secondary-500">No country found</li>}
            </ul>
          </div>
        )}
      </div>

      {/* tax summary */}
      <div className="rounded-xl bg-secondary-50 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Globe2 size={16} className="text-primary" aria-hidden="true" />
          <span className="font-medium text-secondary">{eff.taxName}</span>
          {eff.taxRates.map((r) => (
            <span key={r} className={`rounded-full px-2 py-0.5 text-xs ${r === eff.defaultTaxRate ? 'bg-primary text-white' : 'bg-white text-secondary-600 border border-secondary-200'}`}>{r}%</span>
          ))}
          <span className="text-secondary-500">· {eff.taxIdLabel} · {base.currency} ({base.symbol})</span>
        </div>
        {!base.taxKnown && !custom && (
          <p className="mt-2 text-xs text-warning-dark">No standard tax rates stored for {base.name}. Set them below so invoices are correct.</p>
        )}
        <label className="mt-3 flex items-center gap-2 text-sm text-secondary-700 cursor-pointer">
          <input
            type="checkbox"
            checked={!!custom}
            onChange={(e) => {
              if (e.target.checked) { setRatesText(eff.taxRates.join(', ')); setCustom({}); } else onChange({ ...value, taxSettings: null });
            }}
          />
          <SlidersHorizontal size={14} aria-hidden="true" /> Use our own tax name / rates for this organization
        </label>
      </div>

      {custom && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor={`${idPrefix}-taxname`}>Tax name</label>
            <input id={`${idPrefix}-taxname`} className="input" value={custom.taxName || ''} maxLength={30}
              onChange={(e) => setCustom({ taxName: e.target.value })} placeholder="e.g. VAT, GST, Sales Tax" />
          </div>
          <div>
            <label className="label" htmlFor={`${idPrefix}-taxid`}>Tax number label</label>
            <input id={`${idPrefix}-taxid`} className="input" value={custom.taxIdLabel || ''} maxLength={30}
              onChange={(e) => setCustom({ taxIdLabel: e.target.value })} placeholder="e.g. VAT No., TRN, TIN" />
          </div>
          <div>
            <label className="label" htmlFor={`${idPrefix}-rates`}>Tax rates (%)</label>
            <input id={`${idPrefix}-rates`} className="input" value={ratesText}
              onChange={(e) => {
                setRatesText(e.target.value);
                const rates = [...new Set(e.target.value.split(/[,\s]+/).filter(Boolean).map(Number).filter((n) => Number.isFinite(n) && n >= 0 && n <= 100))].sort((a, b) => a - b);
                if (rates.length) setCustom({ taxRates: rates, defaultTaxRate: rates.includes(custom.defaultTaxRate) ? custom.defaultTaxRate : rates[rates.length - 1] });
              }}
              placeholder="0, 5, 15" />
            <p className="text-xs text-secondary-500 mt-1">Separate with commas.</p>
          </div>
          <div>
            <label className="label" htmlFor={`${idPrefix}-default`}>Usual rate for new products</label>
            <select id={`${idPrefix}-default`} className="input" value={custom.defaultTaxRate ?? ''}
              onChange={(e) => setCustom({ defaultTaxRate: Number(e.target.value) })}>
              {(custom.taxRates || []).map((r) => <option key={r} value={r}>{r}%</option>)}
            </select>
          </div>
        </div>
      )}
    </div>
  );
};

export default CountryTaxFields;
