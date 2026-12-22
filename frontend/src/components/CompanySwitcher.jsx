import { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { adminAPI, tenantAPI } from '../services/api';
import { getViewTenant, setViewTenant } from '../utils/modules';

/**
 * "Viewing" box at the top of the app: chooses whose data every screen shows.
 *  - GrowInch super admin: any organization (and sub-organization).
 *  - Company admin: the main company or one of its sub-organizations.
 * The choice is sent to the server as X-Tenant-Id (see services/api.js).
 */
const CompanySwitcher = ({ isSuperAdmin }) => {
  const [options, setOptions] = useState([]); // [{ id, label }]
  const [current, setCurrent] = useState(getViewTenant());

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        if (isSuperAdmin) {
          const raw = (await adminAPI.getTenants()).data?.data || [];
          const id = (t) => String(t.id || t._id);
          const mains = raw.filter((t) => !t.parentTenant).sort((a, b) => a.name.localeCompare(b.name));
          const list = [];
          for (const m of mains) {
            list.push({ id: id(m), slug: m.slug, label: m.name + (m.isActive === false ? ' (off)' : '') });
            raw
              .filter((s) => String(s.parentTenant) === id(m))
              .sort((a, b) => a.name.localeCompare(b.name))
              .forEach((s) => list.push({ id: id(s), slug: s.slug, label: `   ↳ ${s.name}` + (s.isActive === false ? ' (off)' : '') }));
          }
          if (!alive) return;
          setOptions(list);
          // First time: open the most recently active organization so the screens have data
          if (!list.some((o) => o.id === getViewTenant()) && raw.length) {
            const busiest = [...raw].sort(
              (a, b) =>
                new Date(b.lastActivity || 0) - new Date(a.lastActivity || 0) ||
                (b.productCount || 0) - (a.productCount || 0)
            )[0];
            setViewTenant(id(busiest));
            window.location.reload();
          }
        } else {
          const d = (await tenantAPI.getOrganizations()).data?.data;
          if (!alive || !d?.main) return;
          if (!d.subs?.length) {
            // nothing to switch to: make sure we are on the main company
            if (getViewTenant()) { setViewTenant(''); window.location.reload(); }
            return;
          }
          const list = [{ id: '', label: d.main.name }, ...d.subs.map((s) => ({ id: String(s.id), label: `↳ ${s.name}` }))];
          setOptions(list);
          if (getViewTenant() && !list.some((o) => o.id === getViewTenant())) {
            setViewTenant('');
            window.location.reload();
          }
        }
      } catch {
        /* the box simply stays hidden */
      }
    };
    load();
    return () => { alive = false; };
  }, [isSuperAdmin]);

  const change = (id) => {
    setCurrent(id);
    setViewTenant(id);
    // the chosen organization's dashboard; every page re-loads with its data
    // (a company admin keeps the main company's address, "/" leads there)
    const slug = isSuperAdmin && options.find((o) => o.id === id)?.slug;
    window.location.assign(slug ? `/${slug}` : '/');
  };

  if (options.length < (isSuperAdmin ? 1 : 2)) return null;

  return (
    <label
      className="flex items-center gap-2 min-w-0 rounded-xl bg-primary-50 px-2 sm:px-3 py-1.5 text-sm text-primary"
      title={isSuperAdmin ? 'GrowInch super admin: whose data you are viewing' : 'Switch between your main company and sub-organizations'}
    >
      <Building2 size={16} className="flex-shrink-0" aria-hidden="true" />
      <span className="hidden xl:inline font-medium whitespace-nowrap">Viewing</span>
      <select
        value={current}
        onChange={(e) => change(e.target.value)}
        className="min-w-0 max-w-[8rem] xl:max-w-[12rem] bg-transparent font-semibold text-secondary outline-none cursor-pointer truncate"
        aria-label="Organization whose data you are viewing"
      >
        {options.map((o) => (
          <option key={o.id || 'main'} value={o.id}>{o.label}</option>
        ))}
      </select>
    </label>
  );
};

export default CompanySwitcher;
