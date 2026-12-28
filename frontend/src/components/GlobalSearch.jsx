import { useEffect, useId, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FileText, Loader2, Package, Search, Users } from 'lucide-react';
import { customersAPI, invoicesAPI, productsAPI } from '../services/api';
import { price } from '../utils/country';

const PER_GROUP = 5;

// What the header search looks through. `path` decides who may see the group.
const SOURCES = [
  {
    path: 'products', label: 'Products', icon: Package, load: productsAPI.getAll,
    item: (p) => ({ title: p.name, detail: p.sku, side: price(p.unitPrice), to: `products/${p._id}/edit` }),
  },
  {
    path: 'invoices', label: 'Invoices', icon: FileText, load: invoicesAPI.getAll,
    item: (i) => ({ title: i.invoiceNumber, detail: i.customer?.name, side: price(i.grandTotal), to: `invoices/${i._id}` }),
  },
  {
    path: 'customers', label: 'Customers', icon: Users, load: (params) => customersAPI.getAll({ ...params, isVendor: 'false' }),
    item: (c) => ({ title: c.name, detail: c.phone || c.email, to: `customers?search=${encodeURIComponent(c.name)}` }),
  },
];

/**
 * Header search: products, invoices and customers of the current organization.
 * Enter opens the highlighted result, or the product list filtered by the text.
 *  - variant "bar": box with a drop-down (tablet / desktop)
 *  - variant "panel": full-screen search on phones (onClose closes it)
 */
const GlobalSearch = ({ inputRef, orgUrl, canSee, variant = 'bar', onClose, hint, leading }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const listId = useId();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({ term: '', groups: [], failed: false });
  const [active, setActive] = useState(-1);
  const [attempt, setAttempt] = useState(0);
  const isPanel = variant === 'panel';

  const term = text.trim();
  const sources = SOURCES.filter((s) => canSee(s.path));
  const sourceKey = sources.map((s) => s.path).join();
  const loading = term !== '' && state.term !== term;

  useEffect(() => {
    setActive(-1);
    if (!term) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const results = await Promise.allSettled(sources.map((s) => s.load({ search: term, limit: PER_GROUP })));
      if (cancelled) return;
      setState({
        term,
        failed: results.some((r) => r.status === 'rejected'),
        groups: sources
          .map((s, i) => ({ ...s, items: results[i].status === 'fulfilled' ? (results[i].value.data.data || []).map(s.item) : [] }))
          .filter((g) => g.items.length > 0),
      });
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term, sourceKey, attempt]);

  // Opening any page closes the results
  useEffect(() => {
    setOpen(false);
    setText('');
  }, [location.pathname, location.search]);

  const groups = loading ? [] : state.groups;
  const flat = groups.flatMap((g) => g.items);

  const go = (path) => {
    setOpen(false);
    setText('');
    inputRef.current?.blur();
    navigate(orgUrl(path));
    onClose?.();
  };

  const retry = () => { setState({ term: '', groups: [], failed: false }); setAttempt((n) => n + 1); };

  const onKeyDown = (e) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!flat.length) return;
      e.preventDefault();
      setOpen(true);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i < 0 && step < 0 ? flat.length - 1 : (i + step + flat.length) % flat.length));
    } else if (e.key === 'Enter' && term) {
      e.preventDefault();
      if (flat[active]) go(flat[active].to);
      else if (canSee('products')) go(`products?search=${encodeURIComponent(term)}`);
      else if (flat[0]) go(flat[0].to);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  let index = -1;
  const results = (
    <>
      {loading && (
        <p className="flex items-center justify-center gap-2 p-4 text-sm text-secondary-500">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" /> <span>Loading...</span>
        </p>
      )}
      {!loading && state.failed && (
        <div className="p-4 text-center text-sm text-danger" role="alert">
          <span>Search failed.</span>{' '}
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={retry} className="underline">Try again</button>
        </div>
      )}
      {!loading && !state.failed && flat.length === 0 && (
        <p className="p-4 text-center text-sm text-secondary-500">No results</p>
      )}
      <div id={listId} role="listbox" aria-label="Search results">
        {groups.map((g) => (
          <div key={g.path} role="group" aria-label={g.label} className="py-1.5">
            <p className="px-4 py-1 text-xs font-semibold text-secondary-400 uppercase tracking-wider">{g.label}</p>
            {g.items.map((item) => {
              index += 1;
              const i = index;
              return (
                <button
                  key={item.to + i}
                  id={`${listId}-${i}`}
                  type="button"
                  role="option"
                  aria-selected={active === i}
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(item.to)}
                  className={`w-full flex items-center gap-3 px-4 py-2 text-start ${active === i ? 'bg-primary-50' : ''}`}
                >
                  <g.icon size={16} className="flex-shrink-0 text-secondary-400" aria-hidden="true" />
                  <span className="flex-1 min-w-0" translate="no">
                    <span className="block text-sm font-medium text-secondary truncate">{item.title}</span>
                    {item.detail && <span className="block text-xs text-secondary-500 truncate">{item.detail}</span>}
                  </span>
                  {item.side && <span className="max-w-[40%] truncate text-xs text-secondary-500">{item.side}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {canSee('products') && (
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => go(`products?search=${encodeURIComponent(term)}`)}
          className="w-full px-4 py-2.5 border-t border-secondary-100 text-sm font-medium text-primary text-start hover:bg-secondary-50"
        >
          Show in product list
        </button>
      )}
    </>
  );

  const box = (
    <div className={`flex items-center gap-2 rounded-xl px-3 lg:px-4 py-2.5 w-full min-w-0 transition-all duration-200 ${
      open && !isPanel ? 'bg-white ring-2 ring-primary/20 shadow-sm' : 'bg-secondary-50'
    }`}>
      <Search size={18} className={`flex-shrink-0 transition-colors ${open ? 'text-primary' : 'text-secondary-400'}`} aria-hidden="true" />
      <input
        ref={inputRef}
        type="text"
        value={text}
        onChange={(e) => { setText(e.target.value); setOpen(true); }}
        onKeyDown={onKeyDown}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        placeholder="Search..."
        className="bg-transparent border-none outline-none focus-visible:!ring-0 focus-visible:!ring-offset-0 text-sm w-full text-secondary placeholder:text-secondary-400 min-w-0"
        role="combobox"
        aria-label="Search"
        aria-autocomplete="list"
        aria-expanded={term !== '' && (open || isPanel)}
        aria-controls={listId}
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
      />
      {hint}
    </div>
  );

  if (isPanel) {
    return (
      <div className="flex flex-col h-full">
        <div className="flex items-center gap-3 h-16 flex-shrink-0 px-4 border-b border-secondary-200">
          {leading}
          {box}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">
          {term ? results : <p className="p-4 text-center text-secondary-500 text-sm">Start typing to search...</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full min-w-0 max-w-72">
      {box}
      {open && term && (
        <div className="absolute start-0 top-full mt-2 w-96 max-w-[calc(100vw-2rem)] max-h-[70vh] overflow-y-auto bg-white rounded-xl shadow-lg border border-secondary-100 z-50">
          {results}
        </div>
      )}
    </div>
  );
};

export default GlobalSearch;
