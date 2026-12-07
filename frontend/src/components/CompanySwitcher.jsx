import { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { adminAPI } from '../services/api';
import { getViewTenant, setViewTenant } from '../utils/modules';

/**
 * GrowInch super admin only: choose which company's data every screen shows.
 * The choice is sent to the server as X-Tenant-Id (see services/api.js).
 */
const CompanySwitcher = () => {
  const [companies, setCompanies] = useState([]);
  const [current, setCurrent] = useState(getViewTenant());

  useEffect(() => {
    let alive = true;
    adminAPI
      .getTenants()
      .then((res) => {
        if (!alive) return;
        const raw = res.data?.data || [];
        const list = raw
          .map((t) => ({ id: t.id || t._id, name: t.name, isActive: t.isActive }))
          .sort((a, b) => a.name.localeCompare(b.name));
        setCompanies(list);
        // First time: open the most recently active company so the screens have data
        const valid = list.some((c) => c.id === getViewTenant());
        if (!valid && raw.length) {
          const busiest = [...raw].sort(
            (a, b) =>
              new Date(b.lastActivity || 0) - new Date(a.lastActivity || 0) ||
              (b.productCount || 0) - (a.productCount || 0)
          )[0];
          setViewTenant(busiest.id || busiest._id);
          window.location.reload();
        }
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const change = (id) => {
    setCurrent(id);
    setViewTenant(id);
    window.location.reload(); // every page re-loads with the chosen company's data
  };

  if (!companies.length) return null;

  return (
    <label className="flex items-center gap-2 rounded-xl bg-primary-50 px-3 py-1.5 text-sm text-primary" title="GrowInch super admin: whose data you are viewing">
      <Building2 size={16} className="flex-shrink-0" aria-hidden="true" />
      <span className="hidden md:inline font-medium whitespace-nowrap">Viewing</span>
      <select
        value={current}
        onChange={(e) => change(e.target.value)}
        className="max-w-[11rem] sm:max-w-[14rem] bg-transparent font-semibold text-secondary outline-none cursor-pointer truncate"
        aria-label="Company whose data you are viewing"
      >
        {companies.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}{c.isActive === false ? ' (inactive)' : ''}
          </option>
        ))}
      </select>
    </label>
  );
};

export default CompanySwitcher;
