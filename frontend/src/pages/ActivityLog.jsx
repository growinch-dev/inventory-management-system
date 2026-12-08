import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LogIn, LogOut, ShieldAlert, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { adminAPI } from '../services/api';
import useAuthStore from '../store/authStore';
import { ScrollX, PageHeader, Card, Badge, Button, LoadingSpinner, EmptyState } from '../components/ui';

import { loc } from '../utils/country';
const ACTIONS = {
  login: { label: 'Signed in', variant: 'success', icon: LogIn },
  logout: { label: 'Signed out', variant: 'gray', icon: LogOut },
  login_failed: { label: 'Failed sign-in', variant: 'danger', icon: ShieldAlert },
};
const fmt = (d) => new Date(d).toLocaleString(loc(), { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** GrowInch super admin: who signed in / out of which organization, when and from where. */
const ActivityLog = () => {
  const { user } = useAuthStore();
  const [params, setParams] = useSearchParams();
  const [orgs, setOrgs] = useState([]);
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, pages: 1 });
  const [loading, setLoading] = useState(true);

  const filters = {
    tenant: params.get('tenant') || '',
    action: params.get('action') || '',
    q: params.get('q') || '',
    from: params.get('from') || '',
    to: params.get('to') || '',
    page: Number(params.get('page') || 1),
  };
  const setFilter = (k, v) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    if (k !== 'page') next.delete('page');
    setParams(next, { replace: true });
  };

  useEffect(() => {
    adminAPI.getTenants()
      .then((r) => setOrgs((r.data.data || []).map((t) => ({ id: String(t.id), name: t.name, sub: !!t.parentTenant })).sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => {});
  }, []);

  const load = async () => {
    try {
      setLoading(true);
      const r = await adminAPI.getActivity({ ...filters, limit: 50 });
      setRows(r.data.data || []);
      setMeta({ total: r.data.total, page: r.data.page, pages: r.data.pages });
    } catch (e) {
      toast.error(e.response?.data?.message || 'Could not load the activity log');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, [params.toString()]);

  if (user?.role !== 'super_admin') {
    return <Card><EmptyState title="Not authorized" description="Only the GrowInch super admin can see the usage log." /></Card>;
  }

  const input = 'rounded-lg border border-secondary-200 bg-white px-3 py-2 text-sm w-full';
  return (
    <div className="space-y-6">
      <PageHeader title="Activity log" subtitle="Sign-ins and sign-outs of every organization (kept for one year)">
        <Button variant="secondary" icon={RefreshCw} onClick={load}>Refresh</Button>
      </PageHeader>

      <Card padding="md">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="label" htmlFor="f-org">Organization</label>
            <select id="f-org" className={input} value={filters.tenant} onChange={(e) => setFilter('tenant', e.target.value)}>
              <option value="">All organizations</option>
              <option value="growinch">GrowInch (super admins)</option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.sub ? '↳ ' : ''}{o.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="f-action">Activity</label>
            <select id="f-action" className={input} value={filters.action} onChange={(e) => setFilter('action', e.target.value)}>
              <option value="">All</option>
              <option value="login">Signed in</option>
              <option value="logout">Signed out</option>
              <option value="login_failed">Failed sign-in</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="f-q">User</label>
            <input id="f-q" className={input} placeholder="Name or email" defaultValue={filters.q}
              onKeyDown={(e) => e.key === 'Enter' && setFilter('q', e.currentTarget.value.trim())}
              onBlur={(e) => e.currentTarget.value.trim() !== filters.q && setFilter('q', e.currentTarget.value.trim())} />
          </div>
          <div>
            <label className="label" htmlFor="f-from">From</label>
            <input id="f-from" type="date" className={input} value={filters.from} onChange={(e) => setFilter('from', e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="f-to">To</label>
            <input id="f-to" type="date" className={input} value={filters.to} onChange={(e) => setFilter('to', e.target.value)} />
          </div>
        </div>
      </Card>

      <Card padding="none">
        {loading ? (
          <LoadingSpinner.Container className="h-48" />
        ) : rows.length === 0 ? (
          <EmptyState title="No activity" description="Nothing matches these filters yet." />
        ) : (
          <ScrollX>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-secondary-500 border-b border-secondary-100 bg-secondary-50">
                  <th className="px-4 py-3">When</th>
                  <th className="px-4 py-3">Organization</th>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Activity</th>
                  <th className="px-4 py-3">Device</th>
                  <th className="px-4 py-3">IP address</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const a = ACTIONS[r.action] || ACTIONS.login;
                  return (
                    <tr key={r.id} className="border-b border-secondary-50 last:border-0 hover:bg-secondary-50/60">
                      <td className="px-4 py-3 whitespace-nowrap text-secondary-700">{fmt(r.at)}</td>
                      <td className="px-4 py-3 text-secondary">{r.organization}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-secondary">{r.name || '—'}</p>
                        <p className="text-xs text-secondary-500">{r.email}{r.role ? ` · ${r.role.replace('_', ' ')}` : ''}</p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant={a.variant} size="sm"><a.icon size={12} className="inline -mt-0.5 mr-1" aria-hidden="true" />{a.label}</Badge>
                        {r.reason && <p className="text-xs text-danger mt-1">{r.reason}</p>}
                      </td>
                      <td className="px-4 py-3 text-secondary-600 whitespace-nowrap">{r.device || '—'}</td>
                      <td className="px-4 py-3 font-mono text-xs text-secondary-600">{r.ip || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ScrollX>
        )}
        <div className="flex items-center justify-between px-4 py-3 border-t border-secondary-100 text-sm text-secondary-600">
          <span>{meta.total} entr{meta.total === 1 ? 'y' : 'ies'}</span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" disabled={meta.page <= 1} onClick={() => setFilter('page', String(meta.page - 1))}>Previous</Button>
            <span>Page {meta.page} of {meta.pages}</span>
            <Button size="sm" variant="secondary" disabled={meta.page >= meta.pages} onClick={() => setFilter('page', String(meta.page + 1))}>Next</Button>
          </div>
        </div>
      </Card>
    </div>
  );
};

export default ActivityLog;
