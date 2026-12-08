import { useEffect, useState } from 'react';
import { UserPlus, KeyRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { adminAPI } from '../services/api';
import { Modal, Button, Input, Select, Badge, LoadingSpinner } from './ui';

const ROLES = [
  { value: 'admin', label: 'Admin' },
  { value: 'manager', label: 'Manager' },
  { value: 'staff', label: 'Staff' },
];
const emptyUser = { name: '', email: '', password: '', role: 'staff' };

/** GrowInch super admin: logins of one organization (add, reset password, on / off, role). */
const OrgUsersModal = ({ org, onClose, onChanged }) => {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(emptyUser);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState('');
  const [resetFor, setResetFor] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const limit = Number(org.userLimit ?? 0);
  const active = users.filter((u) => u.isActive).length;
  const full = limit > 0 && active >= limit;

  const load = async () => {
    try {
      setLoading(true);
      setUsers((await adminAPI.getUsers(org.id)).data.data || []);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Could not load users');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, [org.id]);

  const add = async (e) => {
    e.preventDefault();
    try {
      setAdding(true);
      await adminAPI.createUser(org.id, form);
      toast.success(`Login created for ${form.email}`);
      setForm(emptyUser);
      load();
      onChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create the login');
    } finally {
      setAdding(false);
    }
  };

  const update = async (u, data, done) => {
    try {
      setBusy(u.id);
      const res = await adminAPI.updateUser(u.id, data);
      setUsers((list) => list.map((x) => (x.id === u.id ? res.data.data : x)));
      toast.success(done);
      return true;
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save');
      return false;
    } finally {
      setBusy('');
    }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    if (await update(resetFor, { password: newPassword }, `Password changed for ${resetFor.email}`)) {
      setResetFor(null);
      setNewPassword('');
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={`Users · ${org.name}`} size="xl">
      <div className="space-y-6">
        {loading ? (
          <LoadingSpinner.Container className="h-32" />
        ) : (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-secondary-500 border-b border-secondary-100">
                  <th className="py-2 px-1">User</th>
                  <th className="py-2 px-1">Role</th>
                  <th className="py-2 px-1">Login</th>
                  <th className="py-2 px-1 text-right">Password</th>
                </tr>
              </thead>
              <tbody>
                {users.length === 0 && (
                  <tr><td colSpan={4} className="py-4 text-center text-secondary-500">No users yet</td></tr>
                )}
                {users.map((u) => (
                  <tr key={u.id} className="border-b border-secondary-50 last:border-0">
                    <td className="py-2.5 px-1">
                      <p className="font-medium text-secondary">{u.name} {u.isOwner && <Badge variant="primary" size="sm">Owner</Badge>}</p>
                      <p className="text-xs text-secondary-500">{u.email}</p>
                    </td>
                    <td className="py-2.5 px-1">
                      <select
                        value={u.role}
                        disabled={u.isOwner || busy === u.id}
                        onChange={(e) => update(u, { role: e.target.value }, `${u.name} is now ${e.target.value}`)}
                        className="rounded-lg border border-secondary-200 bg-white px-2 py-1 text-sm disabled:opacity-60"
                        aria-label={`Role of ${u.name}`}
                      >
                        {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                      </select>
                    </td>
                    <td className="py-2.5 px-1">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={u.isActive}
                        aria-label={`Login for ${u.name}`}
                        disabled={u.isOwner || busy === u.id}
                        title={u.isOwner ? 'The owner cannot be switched off. Switch off the organization instead.' : ''}
                        onClick={() => update(u, { isActive: !u.isActive }, `${u.name}: login ${u.isActive ? 'switched off' : 'switched on'}`)}
                        className={`relative inline-flex h-6 w-11 rounded-full transition-colors ${u.isActive ? 'bg-primary' : 'bg-secondary-300'} disabled:opacity-60`}
                      >
                        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${u.isActive ? 'translate-x-5' : 'translate-x-0.5'}`} />
                      </button>
                    </td>
                    <td className="py-2.5 px-1 text-right">
                      <Button size="sm" variant="ghost" icon={KeyRound} onClick={() => { setResetFor(u); setNewPassword(''); }}>
                        Reset
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {resetFor && (
          <form onSubmit={savePassword} className="rounded-xl bg-warning-light/40 p-4 flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <Input
                label={`New password for ${resetFor.email}`}
                id="reset-password"
                type="text"
                minLength={8}
                required
                autoFocus
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                helperText="At least 8 characters. Tell the user their new password."
              />
            </div>
            <div className="flex gap-2 sm:pb-6">
              <Button variant="secondary" onClick={() => setResetFor(null)}>Cancel</Button>
              <Button type="submit" loading={busy === resetFor.id}>Save password</Button>
            </div>
          </form>
        )}

        <form onSubmit={add} className="rounded-xl border border-secondary-100 p-4">
          <h3 className="text-base font-semibold text-secondary mb-1 flex items-center gap-2"><UserPlus size={18} /> Add a login</h3>
          <p className={`text-sm mb-3 ${full ? 'text-danger' : 'text-secondary-500'}`}>
            {limit ? `Logins in use: ${active} of ${limit}${full ? ' - raise "Logins" on the organization card to add more.' : ''}` : `Logins in use: ${active} (no limit)`}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Name" id="nu-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input label="Email (login)" id="nu-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input label="Password" id="nu-password" type="text" minLength={8} required value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })} helperText="At least 8 characters" />
            <Select label="Role" id="nu-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} options={ROLES} />
          </div>
          <div className="mt-3 flex justify-end">
            <Button type="submit" icon={UserPlus} loading={adding} disabled={full}>Create login</Button>
          </div>
        </form>
      </div>
    </Modal>
  );
};

export default OrgUsersModal;
