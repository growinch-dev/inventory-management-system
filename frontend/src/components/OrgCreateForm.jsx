import { useState } from 'react';
import { Building2, Globe2, UserRound, Gauge, Upload, Eye, EyeOff, Wand2, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from './ui';
import CountryTaxFields from './CountryTaxFields';
import { readLogoFile } from '../utils/logo';

const Section = ({ n, icon: Icon, title, hint, children }) => (
  <section className="rounded-2xl border border-secondary-100 bg-white p-5">
    <div className="mb-4 flex items-start gap-3">
      <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary">
        <Icon size={18} aria-hidden="true" />
      </span>
      <div>
        <h3 className="text-base font-semibold text-secondary"><span className="text-secondary-400 mr-1">{n}.</span>{title}</h3>
        {hint && <p className="text-xs text-secondary-500 mt-0.5">{hint}</p>}
      </div>
    </div>
    {children}
  </section>
);

const strongPassword = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let p = '';
  const rnd = new Uint32Array(10);
  crypto.getRandomValues(rnd);
  for (const r of rnd) p += chars[r % chars.length];
  return `${p}@${(rnd[0] % 90) + 10}`;
};

/** GrowInch super admin: new organization (company, country & tax, admin login, limits). */
const OrgCreateForm = ({ form, setForm, saving, onSubmit, onCancel, origin }) => {
  const [showPw, setShowPw] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const pickLogo = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const logo = await readLogoFile(file);
      setForm((f) => ({ ...f, logo }));
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto bg-secondary-50/60 p-4 sm:p-6">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Section n={1} icon={Building2} title="Company" hint="Name, link and logo shown on its invoices">
            <div className="flex items-center gap-4 mb-4">
              <div className="flex h-20 w-20 flex-shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-secondary-200 bg-secondary-50">
                {form.logo
                  ? <img src={form.logo} alt="Logo preview" className="max-h-full max-w-full object-contain" />
                  : <Building2 size={26} className="text-secondary-300" aria-hidden="true" />}
              </div>
              <div className="space-y-1.5">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-secondary-200 bg-white px-3 py-1.5 text-sm font-medium text-secondary hover:border-primary hover:text-primary">
                  <Upload size={15} aria-hidden="true" /> {form.logo ? 'Change logo' : 'Upload logo'}
                  <input type="file" accept="image/*" className="hidden" aria-label="Organization logo" onChange={pickLogo} />
                </label>
                {form.logo ? (
                  <button type="button" onClick={() => setForm({ ...form, logo: '' })} className="flex items-center gap-1 text-xs text-danger hover:underline">
                    <Trash2 size={12} /> Remove
                  </button>
                ) : <p className="text-xs text-secondary-400">Optional · PNG, JPG, SVG</p>}
              </div>
            </div>
            <div className="space-y-3">
              <div>
                <label className="label" htmlFor="org-name">Company name *</label>
                <input id="org-name" className="input" value={form.companyName} required onChange={set('companyName')} placeholder="e.g. Blue Spring Water LLC" />
              </div>
              <div>
                <label className="label" htmlFor="org-slug">Login link</label>
                <div className="flex items-center rounded-lg border border-secondary-200 bg-white focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
                  <span className="flex-shrink-0 pl-3 pr-1 text-xs font-mono text-secondary-400 whitespace-nowrap max-w-[60%] truncate">{origin.replace(/^https?:\/\//, '')}/</span>
                  <input id="org-slug" className="min-w-0 w-full bg-transparent py-2 pr-3 font-mono text-sm outline-none" value={form.slug} onChange={set('slug')} placeholder="auto from name" />
                </div>
              </div>
              <div>
                <label className="label" htmlFor="org-phone">Phone</label>
                <input id="org-phone" className="input" value={form.phone} onChange={set('phone')} placeholder="Company phone" />
              </div>
            </div>
          </Section>

          <Section n={2} icon={Globe2} title="Country & tax" hint="Currency, tax and labels on its invoices, prices and reports">
            <CountryTaxFields
              idPrefix="org"
              value={{ countryCode: form.countryCode, taxSettings: form.taxSettings || null }}
              onChange={(v) => setForm((f) => ({ ...f, countryCode: v.countryCode, taxSettings: v.taxSettings }))}
            />
          </Section>

          <Section n={3} icon={UserRound} title="Admin login" hint="The organization's first user (owner)">
            <div className="space-y-3">
              <div>
                <label className="label" htmlFor="org-admin-name">Full name *</label>
                <input id="org-admin-name" className="input" value={form.adminName} required onChange={set('adminName')} placeholder="Admin's name" />
              </div>
              <div>
                <label className="label" htmlFor="org-admin-email">Email (login) *</label>
                <input id="org-admin-email" className="input" type="email" value={form.adminEmail} required onChange={set('adminEmail')} placeholder="admin@company.com" />
              </div>
              <div>
                <label className="label" htmlFor="org-admin-password">Temporary password *</label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input id="org-admin-password" className="input pr-10" type={showPw ? 'text' : 'password'} value={form.adminPassword} required minLength={8}
                      onChange={set('adminPassword')} placeholder="At least 8 characters" autoComplete="new-password" />
                    <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-secondary-400 hover:text-secondary" aria-label={showPw ? 'Hide password' : 'Show password'}>
                      {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  <Button type="button" variant="secondary" icon={Wand2} onClick={() => { setForm({ ...form, adminPassword: strongPassword() }); setShowPw(true); }}>
                    Generate
                  </Button>
                </div>
                <p className="text-xs text-secondary-500 mt-1">Shown once after saving - share it with the admin.</p>
              </div>
            </div>
          </Section>

          <Section n={4} icon={Gauge} title="Limits" hint="You can change these any time on the organization card">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="label" htmlFor="org-user-limit">Max logins</label>
                <input id="org-user-limit" className="input" type="number" min={0} max={1000} value={form.userLimit}
                  onChange={(e) => setForm({ ...form, userLimit: e.target.value === '' ? '' : Number(e.target.value) })} />
                <p className="text-xs text-secondary-500 mt-1">Including the admin. 0 = no limit.</p>
              </div>
              <div>
                <label className="label" htmlFor="org-product-limit">Products allowed</label>
                <select id="org-product-limit" className="input" value={form.productLimit}
                  onChange={(e) => setForm({ ...form, productLimit: Number(e.target.value) })}>
                  {[0, -1, 10, 25, 50, 100, 250, 500, 1000, 5000].map((n) => (
                    <option key={n} value={n}>{n === 0 ? 'No limit' : n < 0 ? 'Not allowed' : `Max ${n} products`}</option>
                  ))}
                </select>
                <p className="text-xs text-secondary-500 mt-1">Raw materials are not counted.</p>
              </div>
            </div>
          </Section>
        </div>
      </div>
      <div className="flex flex-col-reverse gap-2 border-t border-secondary-100 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-end sm:px-6">
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button type="submit" loading={saving} icon={Building2}>Create organization</Button>
      </div>
    </form>
  );
};

export default OrgCreateForm;
