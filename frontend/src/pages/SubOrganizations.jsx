import { useEffect, useState } from 'react';
import { Building2, Plus, ArrowRight, Info } from 'lucide-react';
import toast from 'react-hot-toast';
import { tenantAPI } from '../services/api';
import { getViewTenant, setViewTenant } from '../utils/modules';
import { PageHeader, Button, Card, Input, Modal, Badge, LoadingSpinner } from '../components/ui';

import { taxName } from '../utils/country';
const empty = { name: '', phone: '', gstNumber: '', email: '' };

/**
 * Company admin: separate businesses (sub-organizations) of the same client.
 * Each one has its own products, stock, sales and reports.
 */
const SubOrganizations = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const viewing = getViewTenant();

  const load = async () => {
    try {
      setLoading(true);
      setData((await tenantAPI.getOrganizations()).data.data);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Could not load organizations');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const openOrg = (id) => {
    setViewTenant(id);
    window.location.assign('/');
  };

  const create = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      const res = await tenantAPI.createOrganization(form);
      toast.success(`${res.data.data.name} created`);
      setOpen(false);
      setForm(empty);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSpinner.Container className="h-64" />;
  if (!data?.main) return null;

  const used = data.subs.length;
  const rows = [{ id: '', name: data.main.name, main: true }, ...data.subs.map((s) => ({ ...s, id: String(s.id) }))];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sub-organizations"
        description="Run another business separately: its own products, stock, sales and reports"
      >
        {data.canCreate && <Button icon={Plus} onClick={() => setOpen(true)}>New sub-organization</Button>}
      </PageHeader>

      <Card padding="md">
        <div className="flex items-start gap-3 text-sm text-secondary-600">
          <Info size={18} className="text-primary flex-shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            You have used <b className="text-secondary">{used} of {data.limit}</b> sub-organization{data.limit === 1 ? '' : 's'} allowed by GrowInch.
            Switch between them with the <b className="text-secondary">Viewing</b> box at the top. Users you add while viewing a
            sub-organization can sign in only to that sub-organization.
            {!data.canCreate && used >= data.limit && ' Contact GrowInch to add more.'}
          </p>
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {rows.map((o) => {
          const isCurrent = (viewing || '') === o.id;
          return (
            <Card key={o.id || 'main'} padding="lg">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-primary-50 text-primary flex items-center justify-center flex-shrink-0">
                    <Building2 size={20} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-semibold text-secondary truncate" title={o.name}>{o.name}</h3>
                    <p className="text-xs text-secondary-500 truncate">{o.main ? 'Main company' : o.gstNumber || o.phone || o.email}</p>
                  </div>
                </div>
                {o.main ? <Badge variant="primary">Main</Badge> : o.isActive === false ? <Badge variant="gray">Off</Badge> : <Badge variant="success">Active</Badge>}
              </div>
              <div className="mt-4">
                {isCurrent ? (
                  <p className="text-sm font-medium text-primary">You are working in this one</p>
                ) : (
                  <Button size="sm" variant="secondary" icon={ArrowRight} onClick={() => openOrg(o.id)}>
                    Open
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      <Modal
        isOpen={open}
        onClose={() => setOpen(false)}
        title="New sub-organization"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" form="sub-org-form" loading={saving}>Create</Button>
          </div>
        }
      >
        <form id="sub-org-form" onSubmit={create} className="space-y-4">
          <Input label="Business name" id="sub-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Kovilpatti Unit 2" />
          <Input label="Phone" id="sub-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <Input label={`${taxName()} number`} id="sub-gst" value={form.gstNumber} onChange={(e) => setForm({ ...form, gstNumber: e.target.value.toUpperCase() })} />
          <Input label="Email (optional)" id="sub-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })}
            helperText="Shown on its invoices. Leave empty to use the main company's email." />
          <p className="text-xs text-secondary-500">It starts with your categories and a Main Warehouse. Products, stock and sales stay separate.</p>
        </form>
      </Modal>
    </div>
  );
};

export default SubOrganizations;
