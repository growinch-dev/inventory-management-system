import { useState } from 'react';
import { CalendarClock, Power } from 'lucide-react';
import toast from 'react-hot-toast';
import { adminAPI } from '../services/api';
import { Button } from './ui';

// YYYY-MM-DD in Indian time
const day = (d) => new Date(new Date(d).getTime() + 5.5 * 3600000).toISOString().slice(0, 10);
const addMonths = (ymd, months) => {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, d));
  dt.setUTCDate(dt.getUTCDate() - 1); // 3 months from 1 Jan = until 31 Mar
  return dt.toISOString().slice(0, 10);
};

/**
 * GrowInch super admin: licence period of one organization.
 * Switch on / off, start date, end date (or 3 / 6 / 12 months, or no end date), users.
 */
const LicencePeriodForm = ({ org, onSaved }) => {
  const lic = org.licence || {};
  const managed = !!lic.managed;
  const [enabled, setEnabled] = useState(managed ? lic.enabled !== false : true);
  const [startDate, setStartDate] = useState(managed && lic.starts ? day(lic.starts) : day(Date.now()));
  const [endDate, setEndDate] = useState(managed ? (lic.expires ? day(lic.expires) : '') : addMonths(day(Date.now()), 12));
  const [maxUsers, setMaxUsers] = useState(managed ? lic.maxUsers || 0 : 0);
  const [busy, setBusy] = useState(false);

  const preset = (months) => setEndDate(addMonths(startDate, months));

  const save = async (e) => {
    e?.preventDefault();
    if (endDate && endDate < startDate) { toast.error('The end date is before the start date'); return; }
    try {
      setBusy(true);
      const r = await adminAPI.setLicenseControl(org.id, { enabled, startDate, endDate: endDate || null, maxUsers: Number(maxUsers) || 0 });
      toast.success(r.data.message);
      onSaved?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save the licence');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Remove the licence period of ${org.name}? Licence keys will apply again.`)) return;
    try {
      setBusy(true);
      const r = await adminAPI.removeLicenseControl(org.id);
      toast.success(r.data.message);
      onSaved?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not remove');
    } finally {
      setBusy(false);
    }
  };

  const input = 'rounded-lg border border-secondary-200 bg-white px-3 py-2 text-sm w-full';
  return (
    <form onSubmit={save} className="mt-5 rounded-xl border border-secondary-200 p-4 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-secondary flex items-center gap-2"><CalendarClock size={18} className="text-primary" /> Licence period</h3>
          <p className="text-xs text-secondary-500 mt-0.5">Set by GrowInch. No key needed. Outside these dates, or when switched off, the organization's users see the Licence page.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={`Licence of ${org.name}`}
          onClick={() => setEnabled(!enabled)}
          className={`relative inline-flex h-7 w-12 flex-shrink-0 rounded-full transition-colors ${enabled ? 'bg-success' : 'bg-secondary-300'}`}
          title={enabled ? 'Licence on' : 'Licence off'}
        >
          <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${enabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
        </button>
      </div>
      <p className={`text-sm font-medium flex items-center gap-1.5 ${enabled ? 'text-success' : 'text-danger'}`}>
        <Power size={14} /> {enabled ? 'Licence ON' : 'Licence OFF - the organization cannot use the app'}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="lic-start">Start date</label>
          <input id="lic-start" type="date" className={input} value={startDate} required onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="lic-end">End date</label>
          <input id="lic-end" type="date" className={input} value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Licence length">
        {[[3, '3 months'], [6, '6 months'], [12, '1 year']].map(([m, label]) => (
          <button key={m} type="button" onClick={() => preset(m)}
            className={`rounded-full border px-3 py-1 text-sm ${endDate === addMonths(startDate, m) ? 'border-primary bg-primary-50 text-primary' : 'border-secondary-200 text-secondary-600 hover:border-primary'}`}>
            {label}
          </button>
        ))}
        <button type="button" onClick={() => setEndDate('')}
          className={`rounded-full border px-3 py-1 text-sm ${!endDate ? 'border-primary bg-primary-50 text-primary' : 'border-secondary-200 text-secondary-600 hover:border-primary'}`}>
          No end date
        </button>
      </div>
      <div className="sm:w-1/2">
        <label className="label" htmlFor="lic-users">Users allowed</label>
        <input id="lic-users" type="number" min={0} className={input} value={maxUsers} onChange={(e) => setMaxUsers(e.target.value)} />
        <p className="text-xs text-secondary-500 mt-1">0 = no limit from the licence (the Logins limit still applies).</p>
      </div>
      <div className="flex flex-wrap justify-between gap-2 pt-1">
        {managed ? (
          <Button type="button" variant="ghost" onClick={remove} disabled={busy}>Remove period (use keys)</Button>
        ) : <span />}
        <Button type="submit" loading={busy}>Save licence</Button>
      </div>
    </form>
  );
};

export default LicencePeriodForm;
