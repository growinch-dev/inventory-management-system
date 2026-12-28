import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowLeft, Building2, CheckCircle, Edit, FileText, Package, Truck, XCircle } from 'lucide-react';
import { purchaseOrdersAPI } from '../services/api';
import { useOrgSlug } from '../hooks/useOrgSlug';
import { useLanguage } from '../context/LanguageContext';
import { Badge, Button, Card, ConfirmDialog, LoadingSpinner, PageHeader, ScrollX } from '../components/ui';
import { loc, price, taxIdLabel, taxName } from '../utils/country';
import toast from 'react-hot-toast';

const STATUS_COLORS = { draft: 'gray', confirmed: 'info', partial: 'warning', received: 'success', cancelled: 'danger' };

const day = (value) => (value
  ? new Date(value).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' })
  : '-');

const Fact = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="text-sm text-secondary-500">{label}</dt>
    <dd className="font-medium text-secondary break-words">{children || '-'}</dd>
  </div>
);

/** A purchase order to read. Changing it is a separate page, and only possible while it is a draft. */
const PurchaseOrderDetail = () => {
  const { t } = useLanguage();
  const { id } = useParams();
  const { navigate } = useOrgSlug();
  const [po, setPo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const load = async () => {
    try {
      setPo((await purchaseOrdersAPI.getOne(id)).data.data);
    } catch {
      toast.error('Failed to load purchase order');
      navigate('purchase-orders');
    }
  };
  useEffect(() => { load(); }, [id]);

  const run = async (action, done) => {
    try {
      setBusy(true);
      await action();
      toast.success(done);
      await load();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to update purchase order');
    } finally {
      setBusy(false);
    }
  };

  if (!po) return <LoadingSpinner.Page />;

  const open = ['confirmed', 'partial'].includes(po.status);
  const totals = [
    [t('invoices.subtotal'), po.subtotal],
    ...(po.discountAmount > 0 ? [[t('invoices.discount'), -po.discountAmount]] : []),
    [taxName(), po.totalTax],
    ...(po.shippingCharges > 0 ? [['Shipping', po.shippingCharges]] : []),
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title={po.poNumber}
        subtitle={<Badge variant={STATUS_COLORS[po.status]}>{t(`purchaseOrders.status.${po.status}`)}</Badge>}
        actions={
          <>
            <Button variant="ghost" onClick={() => navigate('purchase-orders')} icon={ArrowLeft}>Back</Button>
            {['draft', 'confirmed'].includes(po.status) && (
              <Button variant="secondary" onClick={() => setCancelling(true)} icon={XCircle} disabled={busy}>Cancel order</Button>
            )}
            {po.status === 'draft' && (
              <>
                <Button variant="secondary" onClick={() => navigate(`purchase-orders/${id}/edit`)} icon={Edit}>{t('common.edit')}</Button>
                <Button onClick={() => run(() => purchaseOrdersAPI.confirm(id), 'Purchase order confirmed')} icon={CheckCircle} loading={busy}>{t('common.confirm')}</Button>
              </>
            )}
            {open && (
              <Button onClick={() => navigate(`purchase-orders/${id}/receive`)} icon={Truck}>{t('purchaseOrders.receive')}</Button>
            )}
          </>
        }
      />

      <Card>
        <Card.Content className="p-6">
          <Card.Title icon={Building2}>Vendor Information</Card.Title>
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
            <Fact label="Vendor">{po.customerName}</Fact>
            <Fact label="Phone">{po.customerPhone}</Fact>
            <Fact label={taxIdLabel()}>{po.customerGst}</Fact>
            <Fact label={t('purchaseOrders.poDate')}>{day(po.poDate)}</Fact>
            <Fact label={t('purchaseOrders.expectedDelivery')}>{day(po.expectedDeliveryDate)}</Fact>
            <Fact label="Delivery Warehouse">{po.deliveryWarehouse?.name}</Fact>
          </dl>
        </Card.Content>
      </Card>

      <Card>
        <Card.Content className="p-6">
          <Card.Title icon={Package}>Order Items</Card.Title>
          <ScrollX className="mt-4">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-secondary-50 text-xs font-semibold text-secondary-600">
                <tr>
                  <th className="px-3 py-3 text-left">Product</th>
                  <th className="px-3 py-3 text-right">Ordered</th>
                  <th className="px-3 py-3 text-right">Received</th>
                  <th className="px-3 py-3 text-right">Rate</th>
                  <th className="px-3 py-3 text-right">Tax %</th>
                  <th className="px-3 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-secondary-100 tabular-nums">
                {po.items.map((item, i) => (
                  <tr key={item._id || i}>
                    <td className="px-3 py-3">
                      <p className="font-medium text-secondary">{item.productName}</p>
                      <code className="text-xs text-secondary-500">{item.sku}</code>
                    </td>
                    <td className="px-3 py-3 text-right">{item.quantity}</td>
                    <td className="px-3 py-3 text-right">{item.receivedQuantity || 0}</td>
                    <td className="px-3 py-3 text-right">{price(item.rate)}</td>
                    <td className="px-3 py-3 text-right">{item.taxRate}%</td>
                    <td className="px-3 py-3 text-right font-medium">{price(item.quantity * item.rate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollX>
          <dl className="mt-4 ml-auto w-full sm:w-72 space-y-2 text-sm tabular-nums">
            {totals.map(([label, amount]) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="text-secondary-600">{label}</dt>
                <dd className="font-medium text-secondary">{amount < 0 ? '-' : ''}{price(Math.abs(amount || 0))}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-4 border-t border-secondary-200 pt-2 text-base font-bold">
              <dt className="text-secondary">{t('invoices.grandTotal')}</dt>
              <dd className="text-primary">{price(po.grandTotal)}</dd>
            </div>
          </dl>
        </Card.Content>
      </Card>

      {(po.termsAndConditions || po.notes) && (
        <Card>
          <Card.Content className="p-6">
            <Card.Title icon={FileText}>Additional Information</Card.Title>
            <dl className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4 whitespace-pre-line">
              <Fact label="Terms & Conditions">{po.termsAndConditions}</Fact>
              <Fact label={t('common.notes')}>{po.notes}</Fact>
            </dl>
          </Card.Content>
        </Card>
      )}

      <ConfirmDialog
        isOpen={cancelling}
        onClose={() => setCancelling(false)}
        onConfirm={async () => { await run(() => purchaseOrdersAPI.cancel(id), 'Purchase order cancelled'); setCancelling(false); }}
        title="Cancel this purchase order?"
        confirmText="Cancel order"
      >
        <p className="text-secondary-600">A cancelled order cannot be opened again.</p>
      </ConfirmDialog>
    </div>
  );
};

export default PurchaseOrderDetail;
