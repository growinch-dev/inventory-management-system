import { useState } from 'react';
import { KeyRound, Copy, Check, ShieldCheck, AlertTriangle, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { Button, Card } from './ui';

export const fetchLicenseStatus = () => api.get('/license/status', { params: { fresh: 1 } }).then((r) => r.data.data);

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Lifetime');

/**
 * Licence activation card (shown on the login screen).
 * Shows this server's Machine ID, accepts a licence key (paste or .lic file) and activates it.
 */
const LicensePanel = ({ status, onActivated, onCancel }) => {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(status?.machineId || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Select the Machine ID and press Ctrl+C');
    }
  };

  const readFile = async (file) => {
    if (!file) return;
    const text = await file.text();
    const m = text.match(/GI1\.[A-Za-z0-9_\-.]+/);
    if (!m) { setError('That file does not contain a GrowInch licence key.'); return; }
    setKey(m[0]);
    setError('');
  };

  const activate = async (e) => {
    e.preventDefault();
    setError('');
    try {
      setBusy(true);
      const res = await api.post('/license/activate', { key });
      toast.success(res.data.message || 'Licence activated');
      onActivated?.(res.data.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not activate the licence. Is the server running?');
    } finally {
      setBusy(false);
    }
  };

  const expired = status?.licenseId && !status?.active;

  return (
    <Card padding="lg" className="shadow-xl">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-primary-50 text-primary flex items-center justify-center flex-shrink-0">
          <KeyRound size={20} />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-secondary">{expired ? 'Renew your GrowInch licence' : 'Activate GrowInch Inventory'}</h2>
          <p className="text-sm text-secondary-500 mt-0.5">
            Send the Machine ID below to GrowInch. You will receive a licence key for this computer.
          </p>
        </div>
      </div>

      {status?.reason && (
        <div className="mt-4 p-3 rounded-lg bg-warning-light text-sm text-secondary-700 flex gap-2">
          <AlertTriangle size={16} className="text-warning flex-shrink-0 mt-0.5" />
          <span>{status.reason}</span>
        </div>
      )}

      <div className="mt-5">
        <label className="label" htmlFor="machine-id">Machine ID of this server</label>
        <div className="flex gap-2">
          <input id="machine-id" readOnly value={status?.machineId || '…'} className="input font-mono tracking-wider text-center flex-1" onFocus={(e) => e.target.select()} />
          <Button type="button" variant="secondary" onClick={copyId} icon={copied ? Check : Copy}>{copied ? 'Copied' : 'Copy'}</Button>
        </div>
      </div>

      <form onSubmit={activate} className="mt-5 space-y-3">
        <div>
          <div className="flex items-center justify-between">
            <label className="label" htmlFor="license-key">Licence key</label>
            <label className="text-xs text-primary font-medium cursor-pointer inline-flex items-center gap-1 mb-1.5">
              <Upload size={12} /> Open .lic file
              <input type="file" accept=".lic,.txt" className="hidden" onChange={(e) => readFile(e.target.files?.[0])} />
            </label>
          </div>
          <textarea
            id="license-key"
            value={key}
            onChange={(e) => { setKey(e.target.value); setError(''); }}
            rows={4}
            spellCheck="false"
            placeholder="GI1.xxxxxxxx…"
            className="input font-mono text-xs break-all"
          />
        </div>
        {error && (
          <div role="alert" className="p-3 rounded-lg bg-danger-light text-danger text-sm flex gap-2">
            <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" /> <span>{error}</span>
          </div>
        )}
        <Button type="submit" loading={busy} disabled={!key.trim()} className="w-full h-11" icon={ShieldCheck}>
          Activate licence
        </Button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="w-full text-sm text-secondary-500 hover:text-secondary">Back to sign in</button>
        )}
      </form>
    </Card>
  );
};

/** One-line licence summary for the login footer. */
export const LicenseFooter = ({ status, onManage }) => {
  if (!status?.required) return null;
  if (!status.active) return null;
  const soon = status.daysLeft !== null && status.daysLeft <= 30;
  return (
    <div className={`mt-4 text-center text-xs ${soon ? 'text-warning' : 'text-secondary-400'}`}>
      <ShieldCheck size={12} className="inline -mt-0.5 mr-1" />
      Licensed to <span className="font-medium">{status.customer}</span> · {status.expires ? `valid until ${fmtDate(status.expires)}` : 'lifetime licence'}
      {soon && ` (${status.daysLeft} day${status.daysLeft === 1 ? '' : 's'} left)`}
      {' · '}
      <button type="button" onClick={onManage} className="underline hover:text-secondary">{soon ? 'Renew' : 'Licence'}</button>
    </div>
  );
};

export default LicensePanel;
