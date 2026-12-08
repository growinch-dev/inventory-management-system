import { useState } from 'react';
import { KeyRound, Copy, Check, ShieldCheck, AlertTriangle, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { Button, Card } from './ui';

import { loc } from '../utils/country';
/** Licence of the signed-in user's organization. */
export const fetchLicenseStatus = () => api.get('/license/status', { params: { fresh: 1 } }).then((r) => r.data.data);

export const fmtLicenceDate = (d) => (d ? new Date(d).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' }) : 'Lifetime');

/** Pulls a licence key out of pasted text or a .lic file. */
export const extractKey = (text) => {
  const m = String(text || '').match(/GI[12]\.[A-Za-z0-9_\-.]+/);
  return m ? m[0] : String(text || '').trim();
};

/**
 * Organization licence card: shows the Organization ID (send it to GrowInch) and
 * activates the key (paste or .lic file).
 *   status    from /api/license/status (or the super admin's organization list)
 *   onActivate(key) -> Promise; defaults to activating for the signed-in organization
 */
const LicensePanel = ({ status, onActivated, onActivate, canActivate = true, compact = false }) => {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(status?.orgId || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Select the Organization ID and press Ctrl+C');
    }
  };

  const readFile = async (file) => {
    if (!file) return;
    const k = extractKey(await file.text());
    if (!/^GI[12]\./.test(k)) { setError('That file does not contain a GrowInch licence key.'); return; }
    setKey(k);
    setError('');
  };

  const activate = async (e) => {
    e.preventDefault();
    setError('');
    try {
      setBusy(true);
      const k = extractKey(key);
      const res = onActivate ? await onActivate(k) : await api.post('/license/activate', { key: k });
      toast.success(res?.data?.message || 'Licence activated');
      setKey('');
      onActivated?.(res?.data?.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not activate the licence. Is the server running?');
    } finally {
      setBusy(false);
    }
  };

  const Wrapper = compact ? 'div' : Card;
  return (
    <Wrapper {...(compact ? {} : { padding: 'lg', className: 'shadow-xl' })}>
      {!compact && (
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary-50 text-primary flex items-center justify-center flex-shrink-0">
            <KeyRound size={20} />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-secondary">
              {status?.active || status?.managed ? 'GrowInch licence' : status?.licenseId ? 'Renew your GrowInch licence' : 'Activate GrowInch Inventory'}
            </h2>
            <p className="text-sm text-secondary-500 mt-0.5">
              {status?.organization ? <><b className="text-secondary">{status.organization}</b>: </> : null}
              {status?.managed
                ? 'your licence period is set by GrowInch.'
                : 'send the Organization ID below to GrowInch. You will receive a licence key for this organization.'}
            </p>
          </div>
        </div>
      )}

      {status?.active ? (
        <div className="mt-4 p-3 rounded-lg bg-success-light text-sm text-secondary-700 flex gap-2">
          <ShieldCheck size={16} className="text-success flex-shrink-0 mt-0.5" />
          <span>
            Licensed to <b>{status.customer}</b> · {status.expires ? `valid until ${fmtLicenceDate(status.expires)}` : status.managed ? 'no end date' : 'lifetime licence'}
            {status.maxUsers ? ` · ${status.maxUsers} users` : ''}
            {status.daysLeft !== null && status.daysLeft !== undefined && status.daysLeft <= 30 ? ` (${status.daysLeft} day${status.daysLeft === 1 ? '' : 's'} left)` : ''}
          </span>
        </div>
      ) : status?.reason ? (
        <div className="mt-4 p-3 rounded-lg bg-warning-light text-sm text-secondary-700 flex gap-2">
          <AlertTriangle size={16} className="text-warning flex-shrink-0 mt-0.5" />
          <span>{status.reason}</span>
        </div>
      ) : null}

      <div className="mt-5">
        <label className="label" htmlFor="org-id">Organization ID</label>
        <div className="flex gap-2">
          <input id="org-id" readOnly value={status?.orgId || '…'} className="input font-mono tracking-wider text-center flex-1" onFocus={(e) => e.target.select()} />
          <Button type="button" variant="secondary" onClick={copyId} icon={copied ? Check : Copy}>{copied ? 'Copied' : 'Copy'}</Button>
        </div>
      </div>

      {canActivate ? (
        <form onSubmit={activate} className="mt-5 space-y-3">
          <div>
            <div className="flex items-center justify-between">
              <label className="label" htmlFor="license-key">{status?.active ? 'New licence key (renewal)' : 'Licence key'}</label>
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
              placeholder="GI2.xxxxxxxx…"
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
        </form>
      ) : (
        <p className="mt-5 text-sm text-secondary-600">
          {status?.managed
            ? 'Your licence period is managed by GrowInch. Contact GrowInch to renew or change it.'
            : 'Ask your organization admin to activate the licence.'}
        </p>
      )}
    </Wrapper>
  );
};

export default LicensePanel;
