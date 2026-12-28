import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  Search,
  ArrowRightLeft,
  Truck,
  CheckCircle2,
  XCircle,
  Clock,
  Package,
  X,
  Send,
  Download,
  Eye,
  AlertTriangle,
  ScanLine,
} from 'lucide-react';
import { transfersAPI, warehousesAPI } from '../services/api';
import toast from 'react-hot-toast';
import {
  PageHeader,
  Card,
  Button,
  Badge,
  Table,
  ActionMenu,
  LoadingSpinner,
  EmptyState,
  StatCard,
  Modal,
} from '../components/ui';
import { useLanguage } from '../context/LanguageContext';
import { useOrgSlug } from '../hooks/useOrgSlug';
import BarcodeScanner from '../components/BarcodeScanner';

import { loc } from '../utils/country';
const transferStatuses = [
  { value: 'draft', label: 'Draft', color: 'gray', icon: Clock },
  { value: 'pending', label: 'Pending', color: 'warning', icon: Clock },
  { value: 'in_transit', label: 'In Transit', color: 'info', icon: Truck },
  { value: 'partial', label: 'Partial', color: 'warning', icon: AlertTriangle },
  { value: 'completed', label: 'Completed', color: 'success', icon: CheckCircle2 },
  { value: 'cancelled', label: 'Cancelled', color: 'danger', icon: XCircle },
];

const transferPriorities = [
  { value: 'low', label: 'Low', color: 'gray' },
  { value: 'normal', label: 'Normal', color: 'info' },
  { value: 'high', label: 'High', color: 'warning' },
  { value: 'urgent', label: 'Urgent', color: 'danger' },
];

const transferReasons = [
  { value: 'restock', label: 'Restock' },
  { value: 'rebalance', label: 'Rebalance Inventory' },
  { value: 'customer_order', label: 'Customer Order' },
  { value: 'return', label: 'Return' },
  { value: 'damage', label: 'Damage' },
  { value: 'other', label: 'Other' },
];

/** Today in the user's time zone, as yyyy-mm-dd */
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const Transfers = () => {
  const { t } = useLanguage();
  const { orgUrl } = useOrgSlug();
  const [transfers, setTransfers] = useState([]);
  const [stats, setStats] = useState(null);
  const [warehouses, setWarehouses] = useState([]);
  const [warehousesLoaded, setWarehousesLoaded] = useState(false);
  const [products, setProducts] = useState([]); // of the chosen source warehouse
  const [productsLoading, setProductsLoading] = useState(false);
  const [receiving, setReceiving] = useState(null); // { transfer, lines }
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });

  const [filters, setFilters] = useState({
    status: '',
    fromWarehouse: '',
    toWarehouse: '',
    priority: '',
  });

  const [showModal, setShowModal] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [viewingTransfer, setViewingTransfer] = useState(null);
  const [saving, setSaving] = useState(false);
  const [showScanner, setShowScanner] = useState(false);

  const [formData, setFormData] = useState({
    fromWarehouse: '',
    toWarehouse: '',
    items: [{ product: '', quantity: 1 }],
    priority: 'normal',
    reason: 'restock',
    notes: '',
    expectedDeliveryDate: '',
  });

  useEffect(() => {
    fetchTransfers();
    fetchWarehouses();
    fetchStats();
  }, [pagination.page, filters.status, filters.fromWarehouse, filters.toWarehouse, filters.priority]);

  // Escape closes the dialog on top
  useEffect(() => {
    if (!(showModal || showViewModal) || showScanner) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setShowModal(false);
      setShowViewModal(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [showModal, showViewModal, showScanner]);

  const needWarehouses = warehousesLoaded && warehouses.length < 2;

  const fetchTransfers = async () => {
    try {
      setLoading(true);
      const params = {
        page: pagination.page,
        limit: 20,
        ...(filters.status && { status: filters.status }),
        ...(filters.fromWarehouse && { fromWarehouse: filters.fromWarehouse }),
        ...(filters.toWarehouse && { toWarehouse: filters.toWarehouse }),
        ...(filters.priority && { priority: filters.priority }),
      };
      const response = await transfersAPI.getAll(params);
      setTransfers(response.data.data);
      setPagination({
        page: response.data.pagination.page,
        totalPages: response.data.pagination.pages,
        total: response.data.pagination.total,
      });
    } catch (error) {
      toast.error('Failed to load transfers');
    } finally {
      setLoading(false);
    }
  };

  const fetchWarehouses = async () => {
    try {
      const response = await warehousesAPI.getList();
      setWarehouses(response.data.data);
      setWarehousesLoaded(true);
    } catch (error) {
      console.error('Failed to load warehouses');
    }
  };

  // The products of the chosen source warehouse
  useEffect(() => {
    setProducts([]);
    if (!showModal || !formData.fromWarehouse) { setProductsLoading(false); return undefined; }
    let stale = false;
    setProductsLoading(true);
    transfersAPI.getProducts(formData.fromWarehouse)
      .then((response) => { if (!stale) setProducts(response.data.data); })
      .catch(() => { if (!stale) toast.error('Failed to load products'); })
      .finally(() => { if (!stale) setProductsLoading(false); });
    return () => { stale = true; };
  }, [showModal, formData.fromWarehouse]);

  const fetchStats = async () => {
    try {
      const response = await transfersAPI.getStats();
      setStats(response.data.data);
    } catch (error) {
      console.error('Failed to load stats');
    }
  };

  const openModal = () => {
    setFormData({
      fromWarehouse: '',
      toWarehouse: '',
      items: [{ product: '', quantity: 1 }],
      priority: 'normal',
      reason: 'restock',
      notes: '',
      expectedDeliveryDate: '',
    });
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
  };

  const viewTransfer = async (transfer) => {
    try {
      const response = await transfersAPI.getOne(transfer._id);
      setViewingTransfer(response.data.data);
      setShowViewModal(true);
    } catch (error) {
      toast.error('Failed to load transfer details');
    }
  };

  const addItem = () => {
    setFormData({
      ...formData,
      items: [...formData.items, { product: '', quantity: 1 }],
    });
  };

  const removeItem = (index) => {
    setFormData({
      ...formData,
      items: formData.items.filter((_, i) => i !== index),
    });
  };

  const updateItem = (index, field, value) => {
    const newItems = [...formData.items];
    newItems[index][field] = value;
    setFormData({ ...formData, items: newItems });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (formData.fromWarehouse === formData.toWarehouse) {
      toast.error('Source and destination warehouses must be different');
      return;
    }

    if (formData.expectedDeliveryDate && formData.expectedDeliveryDate < today()) {
      toast.error('Expected delivery cannot be in the past');
      return;
    }

    const validItems = formData.items.filter(item => item.product && item.quantity > 0);
    if (validItems.length === 0) {
      toast.error('Please add at least one item');
      return;
    }

    if (validItems.some(overStock)) {
      toast.error('A quantity is higher than the stock');
      return;
    }

    try {
      setSaving(true);
      await transfersAPI.create({
        ...formData,
        items: validItems,
      });
      toast.success('Transfer request created successfully');
      closeModal();
      fetchTransfers();
      fetchStats();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to create transfer');
    } finally {
      setSaving(false);
    }
  };

  const handleShip = async (transfer) => {
    if (!window.confirm(`Ship transfer ${transfer.transferNumber}? This will deduct stock from ${transfer.fromWarehouseName}.`)) return;

    try {
      await transfersAPI.ship(transfer._id, {});
      toast.success('Transfer shipped successfully');
      fetchTransfers();
      fetchStats();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to ship transfer');
    }
  };

  // Receiving: everything that is still on its way is filled in, and can be lowered for a partial delivery
  const openReceive = async (transfer) => {
    try {
      const { data } = await transfersAPI.getOne(transfer._id);
      setReceiving({
        transfer: data.data,
        lines: data.data.items.map((item) => {
          const open = item.quantity - (item.receivedQuantity || 0);
          return { product: item.product?._id || item.product, name: item.productName, sku: item.sku, open, quantity: open };
        }).filter((line) => line.open > 0),
      });
    } catch (error) {
      toast.error('Failed to load transfer details');
    }
  };

  const handleReceive = async (e) => {
    e.preventDefault();
    const receivedItems = receiving.lines
      .map((line) => ({ product: line.product, receivedQuantity: Number(line.quantity) || 0 }))
      .filter((line) => line.receivedQuantity > 0);
    if (receivedItems.length === 0) {
      toast.error('Enter the quantity that arrived');
      return;
    }
    try {
      setSaving(true);
      const { data } = await transfersAPI.receive(receiving.transfer._id, { receivedItems });
      toast.success(data.data.status === 'completed' ? 'Transfer received successfully' : 'Part of the transfer received');
      setReceiving(null);
      fetchTransfers();
      fetchStats();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to receive transfer');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async (transfer) => {
    if (!window.confirm(`Cancel transfer ${transfer.transferNumber}?`)) return;

    try {
      await transfersAPI.cancel(transfer._id);
      toast.success('Transfer cancelled');
      fetchTransfers();
      fetchStats();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to cancel transfer');
    }
  };

  const getStatusConfig = (status) => transferStatuses.find(s => s.value === status) || transferStatuses[0];
  const getPriorityConfig = (priority) => transferPriorities.find(p => p.value === priority) || transferPriorities[1];

  const getStatusCount = (status) => {
    if (!stats?.byStatus) return 0;
    const stat = stats.byStatus.find(s => s._id === status);
    return stat?.count || 0;
  };

  const getActionItems = (transfer) => {
    const items = [
      { label: 'View Details', icon: Eye, onClick: () => viewTransfer(transfer) },
    ];

    if (transfer.status === 'pending') {
      items.push({ label: 'Ship Transfer', icon: Send, onClick: () => handleShip(transfer) });
      items.push({ divider: true });
      items.push({ label: 'Cancel', icon: XCircle, onClick: () => handleCancel(transfer), variant: 'danger' });
    }

    if (['in_transit', 'partial'].includes(transfer.status)) {
      items.push({ label: 'Receive Transfer', icon: Download, onClick: () => openReceive(transfer) });
    }

    return items;
  };

  // Lines that ask for more than there is (the same product may be on several lines)
  const overStock = (item) => {
    const product = products.find(p => p._id === item.product);
    if (!product) return false;
    const total = formData.items.reduce((sum, i) => sum + (i.product === item.product ? Number(i.quantity) || 0 : 0), 0);
    return total > product.available;
  };

  // Handle barcode scan
  const handleBarcodeScan = (code) => {
    let searchCode = String(code).trim();
    let productId = null;
    // QR codes of this app: {"type":"PRODUCT","id":"...","sku":"..."}
    try {
      const qrData = JSON.parse(code);
      if (qrData.type === 'PRODUCT') {
        searchCode = qrData.sku || searchCode;
        productId = qrData.id;
      }
    } catch {
      // a plain barcode
    }

    const product = products.find((p) => p._id === productId
      || p.sku.toLowerCase() === searchCode.toLowerCase() || p.barcode === searchCode);
    if (!product) {
      toast.error(`Not in stock in this warehouse: ${searchCode}`);
      return;
    }

    const items = formData.items.map((item) => ({ ...item }));
    const existing = items.find((item) => item.product === product._id);
    const empty = items.find((item) => !item.product);
    if (existing) existing.quantity += 1;
    else if (empty) Object.assign(empty, { product: product._id, quantity: 1 });
    else items.push({ product: product._id, quantity: 1 });
    setFormData({ ...formData, items });
    toast.success(`Added: ${product.name}`);
    setShowScanner(false);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <PageHeader
        title={t('transfers.title')}
        subtitle={t('transfers.subtitle')}
        actions={
          <Button onClick={openModal} icon={Plus}>
            {t('transfers.createTransfer')}
          </Button>
        }
      />

      {/* Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 2xl:grid-cols-6 gap-4">
        {transferStatuses.slice(0, 6).map(status => (
          <StatCard
            key={status.value}
            title={status.label}
            value={getStatusCount(status.value)}
            icon={status.icon}
            iconColor={status.color}
            compact
          />
        ))}
      </div>

      {/* Filters */}
      <Card padding="md">
        <div className="flex flex-wrap gap-4">
          <select
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
            aria-label="Status"
            className="select w-auto min-w-[140px]"
          >
            <option value="">All Statuses</option>
            {transferStatuses.map(status => (
              <option key={status.value} value={status.value}>{status.label}</option>
            ))}
          </select>

          <select
            value={filters.fromWarehouse}
            onChange={(e) => setFilters({ ...filters, fromWarehouse: e.target.value })}
            aria-label="From Warehouse"
            className="select w-auto min-w-[160px]"
          >
            <option value="">From: All Warehouses</option>
            {warehouses.map(wh => (
              <option key={wh._id} value={wh._id}>{wh.name}</option>
            ))}
          </select>

          <select
            value={filters.toWarehouse}
            onChange={(e) => setFilters({ ...filters, toWarehouse: e.target.value })}
            aria-label="To Warehouse"
            className="select w-auto min-w-[160px]"
          >
            <option value="">To: All Warehouses</option>
            {warehouses.map(wh => (
              <option key={wh._id} value={wh._id}>{wh.name}</option>
            ))}
          </select>

          <select
            value={filters.priority}
            onChange={(e) => setFilters({ ...filters, priority: e.target.value })}
            aria-label="Priority"
            className="select w-auto min-w-[120px]"
          >
            <option value="">All Priorities</option>
            {transferPriorities.map(p => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
        </div>
      </Card>

      {/* Transfers Table */}
      <Card padding="none" className="overflow-hidden">
        {loading ? (
          <LoadingSpinner.Container className="h-64" />
        ) : transfers.length === 0 ? (
          <EmptyState
            icon={ArrowRightLeft}
            title="No transfers found"
            description="Create your first transfer to move inventory between warehouses"
            actionText="New Transfer"
            action={openModal}
            actionIcon={Plus}
          />
        ) : (
          <>
            <Table minWidth="min-w-[600px]">
              <Table.Head>
                <Table.Row>
                  <Table.Header>Transfer #</Table.Header>
                  <Table.Header>Route</Table.Header>
                  <Table.Header align="center">Items</Table.Header>
                  <Table.Header align="center">Priority</Table.Header>
                  <Table.Header align="center">Status</Table.Header>
                  <Table.Header className="max-xl:hidden">Created</Table.Header>
                  <Table.Header align="center" className="w-16">Actions</Table.Header>
                </Table.Row>
              </Table.Head>
              <Table.Body>
                {transfers.map((transfer, index) => {
                  const statusConfig = getStatusConfig(transfer.status);
                  const priorityConfig = getPriorityConfig(transfer.priority);
                  const StatusIcon = statusConfig.icon;
                  return (
                    <Table.Row
                      key={transfer._id}
                      className="group hover:bg-secondary-50/50 transition-colors"
                      style={{ animationDelay: `${index * 20}ms` }}
                    >
                      <Table.Cell>
                        <button
                          onClick={() => viewTransfer(transfer)}
                          className="font-medium text-primary hover:text-primary-dark transition-colors whitespace-nowrap"
                        >
                          {transfer.transferNumber}
                        </button>
                        <p className="text-xs text-secondary-500 xl:hidden">{new Date(transfer.createdAt).toLocaleDateString(loc(), { day: '2-digit', month: 'short', year: 'numeric' })}</p>
                      </Table.Cell>
                      <Table.Cell>
                        <div className="flex flex-col xl:flex-row xl:items-center gap-1 xl:gap-2">
                          <div className="text-sm">
                            <span className="text-secondary-600">{transfer.fromWarehouseName}</span>
                          </div>
                          <ArrowRightLeft size={14} className="flex-shrink-0 text-secondary-400" />
                          <div className="text-sm">
                            <span className="text-secondary-600">{transfer.toWarehouseName}</span>
                          </div>
                        </div>
                      </Table.Cell>
                      <Table.Cell align="center">
                        <div className="flex items-center justify-center gap-1.5">
                          <Package size={14} className="text-secondary-400" />
                          <span className="font-medium text-secondary">
                            {transfer.items?.length || 0}
                          </span>
                        </div>
                      </Table.Cell>
                      <Table.Cell align="center">
                        <Badge variant={priorityConfig.color} size="sm">
                          {priorityConfig.label}
                        </Badge>
                      </Table.Cell>
                      <Table.Cell align="center">
                        <div className="flex items-center justify-center gap-1.5">
                          <StatusIcon size={14} className={`max-xl:hidden text-${statusConfig.color}`} />
                          <Badge variant={statusConfig.color} size="sm">
                            {statusConfig.label}
                          </Badge>
                        </div>
                      </Table.Cell>
                      <Table.Cell className="max-xl:hidden">
                        <div>
                          <p className="text-sm text-secondary">
                            {new Date(transfer.createdAt).toLocaleDateString(loc(), {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </p>
                          <p className="text-xs text-secondary-500">
                            by {transfer.requestedBy?.name || 'Unknown'}
                          </p>
                        </div>
                      </Table.Cell>
                      <Table.Cell align="center">
                        <ActionMenu items={getActionItems(transfer)} />
                      </Table.Cell>
                    </Table.Row>
                  );
                })}
              </Table.Body>
            </Table>

            <Table.Pagination
              currentPage={pagination.page}
              totalPages={pagination.totalPages}
              totalItems={pagination.total}
              pageSize={20}
              onPageChange={(page) => setPagination({ ...pagination, page })}
            />
          </>
        )}
      </Card>

      {/* Create Transfer Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-modal p-4 animate-fade-in" role="dialog" aria-modal="true" aria-label="Create transfer">
          <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl animate-scale-in">
            <div className="flex items-center justify-between p-6 border-b border-secondary-100 sticky top-0 bg-white rounded-t-2xl z-10">
              <h2 className="text-xl font-heading font-semibold text-secondary">
                {t('transfers.createTransfer')}
              </h2>
              <button
                onClick={closeModal}
                aria-label="Close"
                className="p-2 hover:bg-secondary-100 rounded-lg transition-colors"
              >
                <X size={20} className="text-secondary-500" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-6">
              {needWarehouses && (
                <div className="rounded-lg bg-warning-light p-4 text-sm text-secondary" role="alert">
                  <p>A transfer needs at least two active warehouses.</p>
                  <Link to={orgUrl('warehouses')} className="font-medium text-primary underline">Open Warehouses</Link>
                </div>
              )}

              {/* Warehouse Selection */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="transfer-from" className="label">From Warehouse *</label>
                  <select
                    id="transfer-from"
                    value={formData.fromWarehouse}
                    onChange={(e) => setFormData({ ...formData, fromWarehouse: e.target.value, items: [{ product: '', quantity: 1 }] })}
                    className="select"
                    required
                  >
                    <option value="">Select source warehouse</option>
                    {warehouses.map(wh => (
                      <option key={wh._id} value={wh._id}>{wh.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="transfer-to" className="label">To Warehouse *</label>
                  <select
                    id="transfer-to"
                    value={formData.toWarehouse}
                    onChange={(e) => setFormData({ ...formData, toWarehouse: e.target.value })}
                    className="select"
                    required
                  >
                    <option value="">Select destination warehouse</option>
                    {warehouses.filter(wh => wh._id !== formData.fromWarehouse).map(wh => (
                      <option key={wh._id} value={wh._id}>{wh.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Items */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <p className="label mb-0">Items to Transfer *</p>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setShowScanner(true)}
                      icon={ScanLine}
                      disabled={!formData.fromWarehouse}
                    >
                      Scan
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={addItem} icon={Plus}>
                      Add Item
                    </Button>
                  </div>
                </div>

                {!formData.fromWarehouse && (
                  <p className="mb-3 text-sm text-secondary-500">Select the source warehouse first to scan products.</p>
                )}
                {formData.fromWarehouse && !productsLoading && products.length === 0 && (
                  <p className="mb-3 text-sm text-danger" role="alert">This warehouse has no products to transfer.</p>
                )}

                <div className="space-y-3">
                  {formData.items.map((item, index) => (
                    <div key={index} className="flex flex-wrap sm:flex-nowrap gap-3 items-start">
                      <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                        <select
                          value={item.product}
                          onChange={(e) => updateItem(index, 'product', e.target.value)}
                          aria-label={`Product ${index + 1}`}
                          className="select"
                          required
                        >
                          <option value="">Select product</option>
                          {products.map(product => (
                            <option key={product._id} value={product._id}>
                              {product.name} ({product.sku}) - Qty: {product.available}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="w-24">
                        <input
                          type="number"
                          value={item.quantity}
                          onChange={(e) => updateItem(index, 'quantity', parseInt(e.target.value) || 0)}
                          aria-label={`Quantity ${index + 1}`}
                          aria-invalid={overStock(item)}
                          className="input text-center"
                          min="1"
                          required
                        />
                        {overStock(item) && (
                          <p className="mt-1 text-xs text-danger" role="alert">
                            <span>More than in stock:</span> <bdi>{products.find(p => p._id === item.product)?.available}</bdi>
                          </p>
                        )}
                      </div>
                      {formData.items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeItem(index)}
                          aria-label={`Remove item ${index + 1}`}
                          className="p-2 text-danger hover:bg-danger-light rounded-lg transition-colors"
                        >
                          <X size={18} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Details */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="transfer-priority" className="label">Priority</label>
                  <select
                    id="transfer-priority"
                    value={formData.priority}
                    onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                    className="select"
                  >
                    {transferPriorities.map(p => (
                      <option key={p.value} value={p.value}>{p.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="transfer-reason" className="label">Reason</label>
                  <select
                    id="transfer-reason"
                    value={formData.reason}
                    onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                    className="select"
                  >
                    {transferReasons.map(r => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="transfer-delivery" className="label">Expected Delivery</label>
                  <input
                    type="date"
                    id="transfer-delivery"
                    min={today()}
                    value={formData.expectedDeliveryDate}
                    onChange={(e) => setFormData({ ...formData, expectedDeliveryDate: e.target.value })}
                    className="input"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="transfer-notes" className="label">Notes</label>
                <textarea
                  id="transfer-notes"
                    value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  rows={3}
                  className="input resize-none"
                  placeholder="Additional notes about this transfer..."
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-secondary-100">
                <Button type="button" variant="secondary" onClick={closeModal}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" loading={saving} disabled={needWarehouses}>
                  {t('transfers.createTransfer')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Transfer Modal */}
      {showViewModal && viewingTransfer && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-modal p-4 animate-fade-in" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl animate-scale-in">
            <div className="flex items-center justify-between p-6 border-b border-secondary-100">
              <div>
                <h2 className="text-xl font-heading font-semibold text-secondary">
                  {viewingTransfer.transferNumber}
                </h2>
                <div className="flex items-center gap-2 mt-1">
                  <Badge variant={getStatusConfig(viewingTransfer.status).color}>
                    {getStatusConfig(viewingTransfer.status).label}
                  </Badge>
                  <Badge variant={getPriorityConfig(viewingTransfer.priority).color}>
                    {getPriorityConfig(viewingTransfer.priority).label} Priority
                  </Badge>
                </div>
              </div>
              <button
                onClick={() => setShowViewModal(false)}
                aria-label="Close"
                className="p-2 hover:bg-secondary-100 rounded-lg transition-colors"
              >
                <X size={20} className="text-secondary-500" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Route */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-2 bg-secondary-50 rounded-xl p-4">
                <div className="w-full min-w-0 text-center sm:flex-1">
                  <p className="text-xs text-secondary-500 mb-1">From</p>
                  <p className="font-semibold text-secondary break-words">{viewingTransfer.fromWarehouseName}</p>
                </div>
                <div className="flex items-center gap-2 px-4">
                  <div className="w-8 h-[2px] bg-secondary-300"></div>
                  <Truck size={20} className="text-primary" />
                  <div className="w-8 h-[2px] bg-secondary-300"></div>
                </div>
                <div className="w-full min-w-0 text-center sm:flex-1">
                  <p className="text-xs text-secondary-500 mb-1">To</p>
                  <p className="font-semibold text-secondary break-words">{viewingTransfer.toWarehouseName}</p>
                </div>
              </div>

              {/* Items */}
              <div>
                <h3 className="font-semibold text-secondary mb-3">Items ({viewingTransfer.items?.length})</h3>
                <div className="border border-secondary-100 rounded-xl overflow-hidden">
                  <table className="w-full">
                    <thead className="bg-secondary-200/60">
                      <tr>
                        <th className="text-left px-4 py-2 text-xs font-semibold text-secondary-600">Product</th>
                        <th className="text-center px-4 py-2 text-xs font-semibold text-secondary-600">Qty</th>
                        <th className="text-center px-4 py-2 text-xs font-semibold text-secondary-600">Received</th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewingTransfer.items?.map((item, index) => (
                        <tr key={index} className="border-t border-secondary-100">
                          <td className="px-4 py-3">
                            <p className="font-medium text-secondary break-words">{item.productName || item.product?.name}</p>
                            <code className="text-xs text-secondary-500">{item.sku || item.product?.sku}</code>
                          </td>
                          <td className="text-center px-4 py-3 font-semibold text-secondary">
                            {item.quantity}
                          </td>
                          <td className="text-center px-4 py-3">
                            <span className={item.receivedQuantity >= item.quantity ? 'text-success font-semibold' : 'text-secondary-500'}>
                              {item.receivedQuantity || 0}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Timeline */}
              <div>
                <h3 className="font-semibold text-secondary mb-3">Timeline</h3>
                <div className="space-y-3">
                  {viewingTransfer.requestedDate && (
                    <div className="flex items-center gap-3 text-sm">
                      <Clock size={16} className="text-secondary-400" />
                      <span className="text-secondary-600">Requested</span>
                      <span className="text-secondary ml-auto">
                        {new Date(viewingTransfer.requestedDate).toLocaleString(loc())}
                      </span>
                    </div>
                  )}
                  {viewingTransfer.shippedDate && (
                    <div className="flex items-center gap-3 text-sm">
                      <Truck size={16} className="text-info" />
                      <span className="text-secondary-600">Shipped</span>
                      <span className="text-secondary ml-auto">
                        {new Date(viewingTransfer.shippedDate).toLocaleString(loc())}
                      </span>
                    </div>
                  )}
                  {viewingTransfer.receivedDate && (
                    <div className="flex items-center gap-3 text-sm">
                      <CheckCircle2 size={16} className="text-success" />
                      <span className="text-secondary-600">Received</span>
                      <span className="text-secondary ml-auto">
                        {new Date(viewingTransfer.receivedDate).toLocaleString(loc())}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {viewingTransfer.notes && (
                <div>
                  <h3 className="font-semibold text-secondary mb-2">Notes</h3>
                  <p className="text-secondary-600 bg-secondary-50 rounded-lg p-3">{viewingTransfer.notes}</p>
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-wrap justify-end gap-3 pt-4 border-t border-secondary-100">
                {viewingTransfer.status === 'pending' && (
                  <>
                    <Button
                      variant="danger"
                      onClick={() => { setShowViewModal(false); handleCancel(viewingTransfer); }}
                    >
                      Cancel Transfer
                    </Button>
                    <Button
                      icon={Send}
                      onClick={() => { setShowViewModal(false); handleShip(viewingTransfer); }}
                    >
                      Ship Transfer
                    </Button>
                  </>
                )}
                {['in_transit', 'partial'].includes(viewingTransfer.status) && (
                  <Button
                    icon={Download}
                    onClick={() => { setShowViewModal(false); openReceive(viewingTransfer); }}
                  >
                    Receive Transfer
                  </Button>
                )}
                {!['pending', 'in_transit', 'partial'].includes(viewingTransfer.status) && (
                  <Button variant="secondary" onClick={() => setShowViewModal(false)}>
                    Close
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Receive: all or part of what is on its way */}
      <Modal
        isOpen={Boolean(receiving)}
        onClose={() => setReceiving(null)}
        closeOnOverlayClick={false}
        title="Receive Transfer"
        description={receiving?.transfer.transferNumber}
      >
        {receiving && (
          <form onSubmit={handleReceive} className="space-y-4">
            <p className="text-sm text-secondary-500">Enter what arrived. The rest can be received later.</p>
            {receiving.lines.map((line, index) => (
              <div key={`${line.product}-${index}`} className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-secondary break-words" translate="no">{line.name}</p>
                  <p className="text-xs text-secondary-500"><span>On its way</span>: <bdi>{line.open}</bdi></p>
                </div>
                <input
                  type="number"
                  min="0"
                  max={line.open}
                  step="any"
                  required
                  value={line.quantity}
                  onChange={(e) => setReceiving({
                    ...receiving,
                    lines: receiving.lines.map((l, i) => (i === index ? { ...l, quantity: e.target.value } : l)),
                  })}
                  aria-label={`Received quantity of ${line.name}`}
                  className="input w-24 flex-none text-center"
                />
              </div>
            ))}
            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="secondary" onClick={() => setReceiving(null)}>{t('common.cancel')}</Button>
              <Button type="submit" loading={saving} icon={Download}>Receive Transfer</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Barcode Scanner Modal */}
      <BarcodeScanner
        isOpen={showScanner}
        onClose={() => setShowScanner(false)}
        onScan={handleBarcodeScan}
      />
    </div>
  );
};

export default Transfers;
