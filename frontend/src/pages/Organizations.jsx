import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Building2, Copy, Check, ExternalLink, X, Users, Clock, FileText, Package, LogIn, SlidersHorizontal, Eye, UserCog, GitBranch } from 'lucide-react';
import OrgUsersModal from '../components/OrgUsersModal';
import LicensePanel, { fmtLicenceDate } from '../components/LicensePanel';
import { readLogoFile } from '../utils/logo';
import LicencePeriodForm from '../components/LicencePeriodForm';
import OrgCreateForm from '../components/OrgCreateForm';
import CountryTaxFields from '../components/CountryTaxFields';
import { MODULES, isModuleOn, setViewTenant, getViewTenant } from '../utils/modules';
import { adminAPI } from '../services/api';
import useAuthStore from '../store/authStore';
import toast from 'react-hot-toast';
import { PageHeader, Button, Card, LoadingSpinner, EmptyState, Badge, Modal, Input } from '../components/ui';

import { COUNTRIES, countryOf, loc, moneyIn } from '../utils/country';
const emptyForm = {
  companyName: '',
  logo: '',
  slug: '',
  adminName: '',
  adminEmail: '',
  adminPassword: '',
  phone: '',
  userLimit: 3,
  productLimit: 0,
  countryCode: 'IN',
  taxSettings: null,
};

// "3 hours ago", "2 days ago", "never"
const timeAgo = (date) => {
  if (!date) return 'never';
  const s = Math.max(0, (Date.now() - new Date(date).getTime()) / 1000);
  if (s < 60) return 'just now';
  const units = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [name, secs] of units) {
    const n = Math.floor(s / secs);
    if (n >= 1) return `${n} ${name}${n > 1 ? 's' : ''} ago`;
  }
  return 'just now';
};

const USAGE = {
  active: { label: 'Using', variant: 'success', hint: 'Seen in the last 7 days' },
  idle: { label: 'Idle', variant: 'warning', hint: 'Last seen 8–30 days ago' },
  inactive: { label: 'Not using', variant: 'danger', hint: 'No login or activity for 30+ days' },
};

const MODULE_GROUPS = [...new Set(MODULES.map((m) => m.group))];

const Organizations = () => {
  const { user } = useAuthStore();
  const [tenants, setTenants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [result, setResult] = useState(null); // { loginUrl, admin, tenant }
  const [copied, setCopied] = useState('');

  const isSuperAdmin = user?.role === 'super_admin';

  useEffect(() => {
    if (isSuperAdmin) fetchTenants();
    else setLoading(false);
  }, []);

  const fetchTenants = async () => {
    try {
      setLoading(true);
      const res = await adminAPI.getTenants();
      setTenants(res.data.data || []);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to load organizations');
    } finally {
      setLoading(false);
    }
  };

  const [usersOrgId, setUsersOrgId] = useState(null);
  const [licenceOrgId, setLicenceOrgId] = useState(null);
  const licenceOrg = tenants.find((x) => x.id === licenceOrgId);
  const [subFor, setSubFor] = useState(null); // main org to add a sub-organization to
  const [subName, setSubName] = useState('');
  const [busyOrg, setBusyOrg] = useState('');

  // main organizations, each followed by its sub-organizations
  const ordered = [
    ...tenants.filter((t) => !t.parentTenant).flatMap((m) => [m, ...tenants.filter((s) => String(s.parentTenant) === String(m.id))]),
    ...tenants.filter((t) => t.parentTenant && !tenants.some((m) => String(m.id) === String(t.parentTenant))),
  ];

  // filters
  const [filters, setFilters] = useState({ q: '', country: '', usage: '', login: '', licence: '' });
  const setF = (k, v) => setFilters((f) => ({ ...f, [k]: v }));
  const licenceState = (t) => (!t.licence?.required ? 'none' : t.licence.active ? 'active' : 'inactive');
  const matches = (t) => {
    const q = filters.q.trim().toLowerCase();
    if (q && ![t.name, t.email, t.slug, t.parentName].some((x) => String(x || '').toLowerCase().includes(q))) return false;
    if (filters.country && (t.countryCode || 'IN') !== filters.country) return false;
    if (filters.usage && t.usageStatus !== filters.usage) return false;
    if (filters.login && (filters.login === 'on') !== !!t.isActive) return false;
    if (filters.licence && licenceState(t) !== filters.licence) return false;
    return true;
  };
  const visible = ordered.filter(matches);
  const filtering = Object.values(filters).some(Boolean);
  const usedCountries = [...new Set(tenants.map((t) => t.countryCode || 'IN'))];

  // Country & tax dialog
  const [taxOrg, setTaxOrg] = useState(null);
  const saveCountryTax = async () => {
    try {
      setBusyOrg(taxOrg.id);
      const r = await adminAPI.setCountry(taxOrg.id, taxOrg.countryCode, taxOrg.taxSettings);
      toast.success(r.data.message);
      setTaxOrg(null);
      fetchTenants();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not save');
    } finally {
      setBusyOrg('');
    }
  };

  const toggleLogin = async (t) => {
    const next = !t.isActive;
    try {
      setBusyOrg(t.id);
      await adminAPI.setStatus(t.id, next);
      setTenants((list) => list.map((x) => (x.id === t.id || String(x.parentTenant) === String(t.id) ? { ...x, isActive: next } : x)));
      toast.success(`${t.name}: login ${next ? 'switched on' : 'switched off'}${t.subOrgCount ? ' (with its sub-organizations)' : ''}`);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not change');
    } finally {
      setBusyOrg('');
    }
  };

  const changeProductLimit = async (t, limit) => {
    try {
      setBusyOrg(t.id);
      await adminAPI.setProductLimit(t.id, limit);
      setTenants((list) => list.map((x) => (x.id === t.id ? { ...x, productLimit: limit } : x)));
      toast.success(limit < 0 ? `${t.name} can no longer add products` : limit ? `${t.name} can have ${limit} products` : `No product limit for ${t.name}`);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not change');
    } finally {
      setBusyOrg('');
    }
  };

  const changeUserLimit = async (t, limit) => {
    try {
      setBusyOrg(t.id);
      await adminAPI.setUserLimit(t.id, limit);
      setTenants((list) => list.map((x) => (x.id === t.id ? { ...x, userLimit: limit } : x)));
      toast.success(limit ? `${t.name} can now have ${limit} login${limit > 1 ? 's' : ''}` : `No login limit for ${t.name}`);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not change');
    } finally {
      setBusyOrg('');
    }
  };

  const changeSubLimit = async (t, limit) => {
    try {
      setBusyOrg(t.id);
      await adminAPI.setSubOrgLimit(t.id, limit);
      setTenants((list) => list.map((x) => (x.id === t.id ? { ...x, subOrgLimit: limit } : x)));
      toast.success(limit ? `${t.name} can now create ${limit} sub-organization${limit > 1 ? 's' : ''}` : `Sub-organizations switched off for ${t.name}`);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not change');
    } finally {
      setBusyOrg('');
    }
  };

  const createSub = async (e) => {
    e.preventDefault();
    try {
      setBusyOrg(subFor.id);
      await adminAPI.createSubOrg(subFor.id, { name: subName });
      toast.success(`${subName} added under ${subFor.name}`);
      setSubFor(null);
      setSubName('');
      fetchTenants();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not create');
    } finally {
      setBusyOrg('');
    }
  };

  const [savingModule, setSavingModule] = useState('');
  const [moduleTenantId, setModuleTenantId] = useState(null);
  const moduleTenant = tenants.find((x) => x.id === moduleTenantId);

  // Open this company's data in every screen (Dashboard, Products, Sales, Reports...)
  const viewCompany = (t) => {
    setViewTenant(t.id);
    window.location.assign('/');
  };

  const toggleModule = async (t, key) => {
    const next = !isModuleOn(t, key);
    try {
      setSavingModule(`${t.id}:${key}`);
      await adminAPI.updateModules(t.id, { [key]: next });
      setTenants((list) => list.map((x) => (x.id === t.id ? { ...x, modules: { ...x.modules, [key]: next } } : x)));
      toast.success(`${MODULES.find((m) => m.key === key).label} ${next ? 'switched on' : 'switched off'} for ${t.name}`);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not change the module');
    } finally {
      setSavingModule('');
    }
  };

  const copy = (text, key) => {
    navigator.clipboard?.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(''), 1500);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      const res = await adminAPI.createTenant(form);
      setResult(res.data.data);
      toast.success('Organization created');
      fetchTenants();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to create organization');
    } finally {
      setSaving(false);
    }
  };

  const openModal = () => {
    setForm(emptyForm);
    setResult(null);
    setShowModal(true);
  };

  const origin = window.location.origin;

  if (!isSuperAdmin) {
    return (
      <Card>
        <EmptyState
          icon={Building2}
          title="Not authorized"
          description="Only the GrowInch platform owner (super admin) can manage customer organizations."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Organizations" description="Create and manage client organizations">
        <Button onClick={openModal} icon={Plus}>Add Organization</Button>
      </PageHeader>

      {!loading && tenants.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          {Object.entries(USAGE).map(([key, u]) => (
            <Card key={key} padding="md" title={u.hint} className={`cursor-pointer ${filters.usage === key ? 'ring-2 ring-primary' : ''}`}
              onClick={() => setF('usage', filters.usage === key ? '' : key)}>
              <p className="text-xs text-secondary-500">{u.label}</p>
              <p className="text-2xl font-bold text-secondary mt-1">{tenants.filter((t) => t.usageStatus === key).length}</p>
              <p className="text-xs text-secondary-400 mt-0.5 hidden sm:block">{u.hint}</p>
            </Card>
          ))}
        </div>
      )}

      {!loading && tenants.length > 0 && (
        <Card padding="sm">
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 items-end" role="search" aria-label="Filter organizations">
            <div className="col-span-2">
              <label className="label" htmlFor="f-q">Search</label>
              <input id="f-q" className="input" placeholder="Name, email or link" value={filters.q} onChange={(e) => setF('q', e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="f-country">Country</label>
              <select id="f-country" className="input" value={filters.country} onChange={(e) => setF('country', e.target.value)}>
                <option value="">All countries</option>
                {usedCountries.map((code) => countryOf(code)).sort((x, y) => x.name.localeCompare(y.name)).map((k) => (
                  <option key={k.code} value={k.code}>{k.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="f-usage">Usage</label>
              <select id="f-usage" className="input" value={filters.usage} onChange={(e) => setF('usage', e.target.value)}>
                <option value="">All</option>
                {Object.entries(USAGE).map(([k, u]) => <option key={k} value={k}>{u.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="f-login">Login</label>
              <select id="f-login" className="input" value={filters.login} onChange={(e) => setF('login', e.target.value)}>
                <option value="">All</option>
                <option value="on">On</option>
                <option value="off">Off</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="f-licence">Licence</label>
              <select id="f-licence" className="input" value={filters.licence} onChange={(e) => setF('licence', e.target.value)}>
                <option value="">All</option>
                <option value="active">Active</option>
                <option value="inactive">Not active / expired</option>
                <option value="none">Not required</option>
              </select>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between text-sm text-secondary-500">
            <span>Showing {visible.length} of {tenants.length} organization{tenants.length === 1 ? '' : 's'}</span>
            {filtering && (
              <button type="button" className="text-primary hover:underline" onClick={() => setFilters({ q: '', country: '', usage: '', login: '', licence: '' })}>
                Clear filters
              </button>
            )}
          </div>
        </Card>
      )}

      {loading ? (
        <LoadingSpinner.Container className="h-64" />
      ) : tenants.length > 0 && visible.length === 0 ? (
        <Card><EmptyState icon={Building2} title="No organization matches" description="Change or clear the filters." /></Card>
      ) : tenants.length === 0 ? (
        <Card>
          <EmptyState
            icon={Building2}
            title="No organizations yet"
            description="Create your first client organization to get started"
            actionText="Add Organization"
            actionOnClick={openModal}
            actionIcon={Plus}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visible.map((t) => {
            const url = `${origin}/${t.slug}`;
            return (
              <Card key={t.id} padding="lg">
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-secondary truncate" title={t.name}>{t.name}</h3>
                    {t.parentTenant ? (
                      <p className="text-xs text-primary flex items-center gap-1 truncate"><GitBranch size={12} /> Sub-organization of {t.parentName}</p>
                    ) : (
                      <p className="text-xs text-secondary-500 truncate">{t.email}</p>
                    )}
                    <p className="text-xs text-secondary-500 mt-0.5">
                      <span className="inline-block rounded bg-secondary-100 px-1.5 py-0.5 font-mono text-[10px] text-secondary-700 mr-1">{t.countryCode || 'IN'}</span>
                      {countryOf(t.countryCode).name} · {countryOf(t.countryCode).taxName} · {countryOf(t.countryCode).currency}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge variant={(USAGE[t.usageStatus] || USAGE.inactive).variant} title={(USAGE[t.usageStatus] || USAGE.inactive).hint}>
                      {(USAGE[t.usageStatus] || USAGE.inactive).label}
                    </Badge>
                    {!t.isActive && <Badge variant="gray">Login off</Badge>}
                  </div>
                </div>
                <dl className="mb-3 space-y-1.5 text-xs text-secondary-600">
                  <div className="flex items-center gap-1.5" title={t.lastLogin ? new Date(t.lastLogin).toLocaleString(loc()) : ''}>
                    <LogIn size={13} className="text-secondary-400" />
                    <dt className="text-secondary-500">Last login:</dt>
                    <dd className="font-medium text-secondary truncate">
                      {timeAgo(t.lastLogin)}{t.lastLoginBy ? ` · ${t.lastLoginBy}` : ''}
                    </dd>
                  </div>
                  <div className="flex items-center gap-1.5" title={t.lastActivity ? new Date(t.lastActivity).toLocaleString(loc()) : ''}>
                    <Clock size={13} className="text-secondary-400" />
                    <dt className="text-secondary-500">Last entry:</dt>
                    <dd className="font-medium text-secondary">{timeAgo(t.lastActivity)}</dd>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <FileText size={13} className="text-secondary-400" />
                    <dt className="text-secondary-500">Last 30 days:</dt>
                    <dd className="font-medium text-secondary">
                      {t.invoicesLast30Days} invoice{t.invoicesLast30Days === 1 ? '' : 's'}
                      {t.salesLast30Days > 0 ? ` · ${moneyIn(t.countryCode, t.salesLast30Days)}` : ''}
                    </dd>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Package size={13} className="text-secondary-400" />
                    <dt className="text-secondary-500">Products:</dt>
                    <dd className="font-medium text-secondary">{t.productCount}</dd>
                  </div>
                </dl>
                <div className="flex items-center gap-2 bg-secondary-50 rounded-lg px-3 py-2 text-sm">
                  <span className="truncate font-mono text-secondary-700 flex-1" title={url}>/{t.slug}</span>
                  <button onClick={() => copy(url, t.id)} className="text-secondary-400 hover:text-primary" title="Copy login link">
                    {copied === t.id ? <Check size={15} className="text-success" /> : <Copy size={15} />}
                  </button>
                  <a href={url} target="_blank" rel="noreferrer" className="text-secondary-400 hover:text-primary" title="Open login">
                    <ExternalLink size={15} />
                  </a>
                </div>
                <div className="mt-4 pt-3 border-t border-secondary-100">
                  {(() => {
                    const onCount = MODULES.filter((m) => isModuleOn(t, m.key)).length;
                    const off = MODULES.filter((m) => !isModuleOn(t, m.key)).map((m) => m.label);
                    return (
                      <p className="text-xs text-secondary-600 mb-3" title={off.length ? `Off: ${off.join(', ')}` : 'All modules on'}>
                        <span className="font-semibold text-secondary">Modules: {onCount} of {MODULES.length} on</span>
                        {off.length > 0 && <span className="block truncate text-secondary-400">Off: {off.join(', ')}</span>}
                      </p>
                    );
                  })()}
                  <div className="space-y-2 mb-3 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-secondary">Login {t.isActive ? 'on' : 'off'}</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={!!t.isActive}
                        aria-label={`Login for ${t.name}`}
                        disabled={busyOrg === t.id}
                        onClick={() => toggleLogin(t)}
                        className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full transition-colors ${t.isActive ? 'bg-primary' : 'bg-secondary-300'} disabled:opacity-60`}
                      >
                        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${t.isActive ? 'translate-x-5' : 'translate-x-0.5'}`} />
                      </button>
                    </div>
                    {(() => {
                      const l = t.licence || {};
                      const text = !l.required
                        ? 'not required'
                        : l.managed && l.enabled === false
                          ? 'switched off'
                          : l.active
                            ? (l.expires ? `until ${fmtLicenceDate(l.expires)}` : 'no end date') + (l.maxUsers ? ` · ${l.maxUsers} users` : '')
                            : l.managed && l.starts && new Date(l.starts) > new Date()
                              ? `starts ${fmtLicenceDate(l.starts)}`
                              : l.expires && new Date(l.expires) < new Date()
                                ? `expired ${fmtLicenceDate(l.expires)}`
                                : t.parentTenant ? 'uses main company licence' : 'not active';
                      const good = !l.required || l.active;
                      return (
                        <div className="flex items-center justify-between gap-3">
                          <span className="min-w-0 text-secondary leading-tight">
                            Licence{l.managed ? ' (period)' : ''}
                            <span className={`block text-xs truncate ${good ? (l.required ? 'text-success' : 'text-secondary-400') : 'text-danger'}`} title={l.reason || ''}>
                              {text}
                            </span>
                          </span>
                          <button type="button" onClick={() => setLicenceOrgId(t.id)}
                            className="rounded-lg border border-secondary-200 bg-white px-2 py-1 text-xs font-medium text-secondary hover:border-primary hover:text-primary">
                            {l.required ? 'Manage' : 'Set'}
                          </button>
                        </div>
                      );
                    })()}
                    {!t.parentTenant && (
                      <div className="flex items-center justify-between gap-3">
                        <span className="min-w-0 text-secondary leading-tight">
                          Country &amp; tax
                          <span className="block truncate text-xs text-secondary-400" title={t.taxSummary}>{t.taxSummary}{t.taxSettings ? ' (own)' : ''}</span>
                        </span>
                        <button type="button" onClick={() => setTaxOrg({ id: t.id, name: t.name, subs: t.subOrgCount, countryCode: t.countryCode || 'IN', taxSettings: t.taxSettings || null })}
                          className="rounded-lg border border-secondary-200 bg-white px-2 py-1 text-xs font-medium text-secondary hover:border-primary hover:text-primary">
                          Change
                        </button>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-3">
                      <label htmlFor={`ul-${t.id}`} className="min-w-0 text-secondary leading-tight">
                        Logins
                        <span className={`block text-xs ${t.userLimit && (t.activeUserCount || 0) >= t.userLimit ? 'text-danger' : 'text-secondary-400'}`}>
                          {t.activeUserCount || 0} in use{t.userLimit ? ` of ${t.userLimit}` : ''}
                        </span>
                      </label>
                      <select
                        id={`ul-${t.id}`}
                        value={t.userLimit ?? 3}
                        disabled={busyOrg === t.id}
                        onChange={(e) => changeUserLimit(t, Number(e.target.value))}
                        className="rounded-lg border border-secondary-200 bg-white px-2 py-1 text-sm"
                        title="How many logins this organization may have (including its admin)"
                      >
                        {[...new Set([1, 2, 3, 4, 5, 10, 15, 20, 25, 50, 100, t.userLimit ?? 3, 0])].sort((a, b) => (a || 1e9) - (b || 1e9)).map((n) => (
                          <option key={n} value={n}>{n === 0 ? 'No limit' : `Max ${n}`}</option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <label htmlFor={`pl-${t.id}`} className="min-w-0 text-secondary leading-tight">
                        Products
                        <span className={`block text-xs ${t.productLimit < 0 || (t.productLimit > 0 && (t.limitedProductCount || 0) >= t.productLimit) ? 'text-danger' : 'text-secondary-400'}`}>
                          {t.limitedProductCount || 0} added{t.productLimit > 0 ? ` of ${t.productLimit}` : ''}
                        </span>
                      </label>
                      <select
                        id={`pl-${t.id}`}
                        value={t.productLimit ?? 0}
                        disabled={busyOrg === t.id}
                        onChange={(e) => changeProductLimit(t, Number(e.target.value))}
                        className="rounded-lg border border-secondary-200 bg-white px-2 py-1 text-sm"
                        title="Can this organization add products, and how many (raw materials are not counted)"
                      >
                        {[...new Set([0, -1, 10, 25, 50, 100, 250, 500, 1000, 5000, t.productLimit ?? 0])]
                          .sort((a, b) => (a <= 0 ? a - 1e9 : a) - (b <= 0 ? b - 1e9 : b))
                          .map((n) => (
                            <option key={n} value={n}>{n === 0 ? 'No limit' : n < 0 ? 'Not allowed' : `Max ${n}`}</option>
                          ))}
                      </select>
                    </div>
                    {!t.parentTenant && (
                      <div className="flex items-center justify-between gap-3">
                        <label htmlFor={`sub-${t.id}`} className="min-w-0 text-secondary leading-tight">
                          Sub-organizations
                          <span className="block text-xs text-secondary-400">{t.subOrgCount || 0} made · allowed</span>
                        </label>
                        <div className="flex items-center gap-1.5">
                          <select
                            id={`sub-${t.id}`}
                            value={t.subOrgLimit || 0}
                            disabled={busyOrg === t.id}
                            onChange={(e) => changeSubLimit(t, Number(e.target.value))}
                            className="rounded-lg border border-secondary-200 bg-white px-2 py-1 text-sm"
                            title="How many sub-organizations the company's admin may create"
                          >
                            {[0, 1, 2, 3, 4, 5, 10].map((n) => <option key={n} value={n}>{n === 0 ? 'None' : n}</option>)}
                          </select>
                          <button type="button" onClick={() => { setSubFor(t); setSubName(''); }}
                            className="p-1.5 rounded-lg text-secondary-500 hover:text-primary hover:bg-primary-50" title="Add a sub-organization now" aria-label={`Add a sub-organization to ${t.name}`}>
                            <Plus size={16} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <Button size="sm" variant="secondary" icon={SlidersHorizontal} onClick={() => setModuleTenantId(t.id)}>
                      Modules
                    </Button>
                    <Button size="sm" variant="secondary" icon={UserCog} onClick={() => setUsersOrgId(t.id)}>
                      Users
                    </Button>
                    <Button size="sm" icon={Eye} onClick={() => viewCompany(t)}
                      title="Open this company's data in every screen">
                      {getViewTenant() === t.id ? 'Viewing' : 'View'}
                    </Button>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-1.5 text-xs text-secondary-500">
                  <Users size={13} /> {t.userCount} user{t.userCount === 1 ? '' : 's'}
                  <Link to={`/admin/activity?tenant=${t.id}`} className="ml-2 text-primary hover:underline" title="Sign-ins and sign-outs of this organization">
                    Activity log
                  </Link>
                  {t.subscriptionPlan && <span className="ml-auto capitalize">{t.subscriptionPlan}</span>}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {usersOrgId && tenants.find((x) => x.id === usersOrgId) && (
        <OrgUsersModal org={tenants.find((x) => x.id === usersOrgId)} onClose={() => setUsersOrgId(null)} onChanged={fetchTenants} />
      )}

      <Modal
        isOpen={!!subFor}
        onClose={() => setSubFor(null)}
        title={subFor ? `New sub-organization of ${subFor.name}` : ''}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setSubFor(null)}>Cancel</Button>
            <Button type="submit" form="super-sub-form" loading={!!subFor && busyOrg === subFor.id}>Create</Button>
          </div>
        }
      >
        <form id="super-sub-form" onSubmit={createSub} className="space-y-3">
          <Input label="Business name" id="super-sub-name" required value={subName} onChange={(e) => setSubName(e.target.value)} placeholder="e.g. Branch 2" />
          <p className="text-xs text-secondary-500">
            Separate products, stock, sales and reports. The company's admin opens it from the Viewing box.
            GrowInch can add sub-organizations here even above the allowed number.
          </p>
        </form>
      </Modal>

      {/* GrowInch licence of one organization */}
      {licenceOrg && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-modal p-4"
          onClick={(e) => e.target === e.currentTarget && setLicenceOrgId(null)}>
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl p-6" role="dialog" aria-modal="true" aria-labelledby="lic-title">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="lic-title" className="text-xl font-heading font-semibold text-secondary">Licence · {licenceOrg.name}</h2>
                <p className="text-sm text-secondary-500 mt-1">
                  Switch the licence on or off and set its start and end date below (no key needed),
                  or activate a key made in the GrowInch License Generator.
                  {licenceOrg.parentTenant ? " A sub-organization uses its main company's licence." : ''}
                </p>
              </div>
              <button onClick={() => setLicenceOrgId(null)} className="p-2 hover:bg-secondary-100 rounded-lg" aria-label="Close">
                <X size={20} className="text-secondary-500" />
              </button>
            </div>
            <LicencePeriodForm key={licenceOrg.id + String(licenceOrg.licence?.expires)} org={licenceOrg} onSaved={() => { setLicenceOrgId(null); fetchTenants(); }} />
            {!licenceOrg.licence?.managed && (
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-medium text-secondary-600">Or activate a licence key (GrowInch License Generator)</summary>
                <LicensePanel
                  compact
                  status={{ ...(licenceOrg.licence || {}), organization: licenceOrg.name }}
                  onActivate={(key) => adminAPI.setLicense(licenceOrg.id, key)}
                  onActivated={() => { setLicenceOrgId(null); fetchTenants(); }}
                />
              </details>
            )}
          </div>
        </div>
      )}

      {/* Manage modules for one company */}
      {moduleTenant && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-modal p-4"
          onClick={(e) => e.target === e.currentTarget && setModuleTenantId(null)}
        >
          <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="modules-title">
            <div className="flex items-start justify-between gap-3 p-6 border-b border-secondary-100 sticky top-0 bg-white rounded-t-2xl z-10">
              <div className="min-w-0">
                <h2 id="modules-title" className="text-xl font-heading font-semibold text-secondary truncate">Modules · {moduleTenant.name}</h2>
                <p className="text-sm text-secondary-500 mt-1">
                  Switched-off modules are hidden from this company's admin, managers and staff.
                  You (GrowInch super admin) always see everything.
                </p>
              </div>
              <button onClick={() => setModuleTenantId(null)} className="p-2 hover:bg-secondary-100 rounded-lg" aria-label="Close">
                <X size={20} className="text-secondary-500" />
              </button>
            </div>
            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6">
              {MODULE_GROUPS.map((group) => (
                <section key={group}>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-secondary-500 mb-2">{group}</h3>
                  <div className="space-y-1">
                    {MODULES.filter((m) => m.group === group).map((m) => {
                      const on = isModuleOn(moduleTenant, m.key);
                      const busy = savingModule === `${moduleTenant.id}:${m.key}`;
                      return (
                        <div key={m.key} className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 hover:bg-secondary-50">
                          <span className={`text-sm ${on ? 'text-secondary' : 'text-secondary-400 line-through'}`}>{m.label}</span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={on}
                            aria-label={`${m.label} for ${moduleTenant.name}`}
                            disabled={busy}
                            onClick={() => toggleModule(moduleTenant, m.key)}
                            className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full transition-colors ${on ? 'bg-primary' : 'bg-secondary-300'} ${busy ? 'opacity-60' : ''}`}
                          >
                            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : 'translate-x-0.5'}`} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
            <div className="px-6 pb-6 flex justify-end">
              <Button onClick={() => setModuleTenantId(null)}>Done</Button>
            </div>
          </div>
        </div>
      )}

      {taxOrg && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-modal p-4"
          onClick={(e) => e.target === e.currentTarget && setTaxOrg(null)}>
          <div className="bg-white rounded-2xl w-full max-w-xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden" role="dialog" aria-modal="true" aria-labelledby="tax-title">
            <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-secondary-100">
              <div>
                <h2 id="tax-title" className="text-xl font-heading font-semibold text-secondary">Country &amp; tax · {taxOrg.name}</h2>
                <p className="text-sm text-secondary-500 mt-0.5">New invoices, prices and reports use these. Existing invoices are not changed.{taxOrg.subs ? ' Its sub-organizations change too.' : ''}</p>
              </div>
              <button onClick={() => setTaxOrg(null)} className="p-2 hover:bg-secondary-100 rounded-lg" aria-label="Close"><X size={20} className="text-secondary-500" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              <CountryTaxFields idPrefix="edit" value={taxOrg} onChange={(v) => setTaxOrg((o) => ({ ...o, ...v }))} />
            </div>
            <div className="flex justify-end gap-2 border-t border-secondary-100 px-6 py-3">
              <Button variant="secondary" onClick={() => setTaxOrg(null)}>Cancel</Button>
              <Button loading={busyOrg === taxOrg.id} onClick={saveCountryTax}>Save</Button>
            </div>
          </div>
        </div>
      )}

      {/* Add Organization Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-modal p-4">
          <div className={`bg-white rounded-2xl w-full shadow-2xl flex flex-col overflow-hidden ${result ? 'max-w-lg' : 'max-w-5xl h-[92vh]'}`} role="dialog" aria-modal="true" aria-labelledby="new-org-title">
            <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-secondary-100 bg-white">
              <div>
                <h2 id="new-org-title" className="text-xl font-heading font-semibold text-secondary">
                  {result ? 'Organization created' : 'New organization'}
                </h2>
                {!result && <p className="text-sm text-secondary-500 mt-0.5">Set up a customer company: its country and tax, admin login and limits.</p>}
              </div>
              <button onClick={() => setShowModal(false)} className="p-2 hover:bg-secondary-100 rounded-lg" aria-label="Close">
                <X size={20} className="text-secondary-500" />
              </button>
            </div>

            {result ? (
              <div className="p-6 space-y-4">
                <p className="text-sm text-secondary-600">Share this link and login with the customer:</p>
                <div className="space-y-3">
                  <div>
                    <label className="label">Login link</label>
                    <div className="flex items-center gap-2 bg-secondary-50 rounded-lg px-3 py-2">
                      <span className="truncate font-mono text-sm text-primary flex-1">{result.loginUrl}</span>
                      <button onClick={() => copy(result.loginUrl, 'url')} className="text-secondary-400 hover:text-primary" aria-label="Copy login link">
                        {copied === 'url' ? <Check size={16} className="text-success" /> : <Copy size={16} />}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="bg-secondary-50 rounded-lg px-3 py-2">
                      <p className="text-xs text-secondary-400">Admin email</p>
                      <p className="font-medium text-secondary truncate">{result.admin.email}</p>
                    </div>
                    <div className="bg-secondary-50 rounded-lg px-3 py-2">
                      <p className="text-xs text-secondary-400">Temp password</p>
                      <p className="font-medium text-secondary">{form.adminPassword}</p>
                    </div>
                  </div>
                  <p className="text-xs text-secondary-400">Ask the customer to change this password after first login.</p>
                </div>
                <div className="flex justify-end gap-3 pt-2">
                  <Button variant="secondary" onClick={() => { setResult(null); setForm(emptyForm); }}>Add Another</Button>
                  <Button onClick={() => setShowModal(false)}>Done</Button>
                </div>
              </div>
            ) : (
              <OrgCreateForm form={form} setForm={setForm} saving={saving} onSubmit={handleSubmit} onCancel={() => setShowModal(false)} origin={origin} />
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Organizations;
