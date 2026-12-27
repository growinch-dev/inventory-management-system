import { useState, useEffect, useRef } from 'react';
import { ImportButton } from '../components/ImportModal';
import { Link, useSearchParams } from 'react-router-dom';
import { useOrgSlug } from '../hooks/useOrgSlug';
import {
  Plus,
  Edit,
  Trash2,
  QrCode,
  AlertTriangle,
  Package,
  Eye,
} from 'lucide-react';
import { productsAPI, categoriesAPI } from '../services/api';
import toast from 'react-hot-toast';
import { Search } from 'lucide-react';
import {
  PageHeader,
  Card,
  Button,
  Badge,
  Table,
  ActionMenu,
  LoadingSpinner,
  EmptyState,
  Modal,
  ConfirmDialog,
} from '../components/ui';
import { useLanguage } from '../context/LanguageContext';
import usePlanLimits from '../hooks/usePlanLimits';
import useAuthStore from '../store/authStore';
import UpgradeModal from '../components/UpgradeModal';

import { defaultTaxRate, itemCodeLabel, loc, price, taxName } from '../utils/country';
const PAGE_SIZE = 20;
const count = (n) => Number(n || 0).toLocaleString(loc(), { maximumFractionDigits: 2 });

const Products = () => {
  const { t } = useLanguage();
  const { navigate, orgUrl } = useOrgSlug();
  // Search, filters and page live in the address, so they survive a refresh and can be shared
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get('search') || '';
  const category = searchParams.get('category') || '';
  const showLowStock = searchParams.get('lowStock') === 'true';
  const page = Math.max(1, parseInt(searchParams.get('page'), 10) || 1);
  /** Changes some of them; empty values leave the address. Any change but the page itself goes to page 1. */
  const updateParams = (changes) => setSearchParams((prev) => {
    const next = new URLSearchParams(prev);
    next.delete('page');
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, String(v)) : next.delete(k)));
    return next;
  }, { replace: true });
  const [searchText, setSearchText] = useState(search); // what is typed; becomes `search` after a pause
  const typedSearch = useRef(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [pagination, setPagination] = useState({ totalPages: 1, total: 0 });
  const [productToDelete, setProductToDelete] = useState(null);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [showDetailModal, setShowDetailModal] = useState(false);

  // Plan limits hook
  const { enforceLimit, upgradeModal, closeUpgradeModal } = usePlanLimits();
  // Products this organization may add (set by GrowInch): 0 = no limit, -1 = not allowed
  const { user, tenant } = useAuthStore();
  const productLimit = user?.role === 'super_admin' && !tenant ? 0 : Number(tenant?.productLimit || 0);
  const addingBlocked = productLimit < 0;

  // this organization's own categories
  const [orgCategories, setOrgCategories] = useState([]);
  useEffect(() => {
    categoriesAPI.getAll()
      .then((r) => setOrgCategories((r.data.data || []).map((c) => ({ value: c.value, label: c.name }))))
      .catch(() => setOrgCategories([]));
  }, []);
  const categoryLabel = (v) => {
    if (!v) return '';
    const found = orgCategories.find((c) => c.value === v);
    if (found) return found.label;
    // Fallback: format slug as human-readable (e.g., "raw_material_bottles" -> "Raw Material Bottles")
    return v.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  };
  const categoryOptions = [
    { value: '', label: 'All Categories' },
    ...orgCategories,
  ];

  useEffect(() => {
    fetchProducts();
  }, [search, category, showLowStock, page]);

  // Live search: the typed text is applied after a short pause
  const applySearch = () => {
    const text = searchText.trim();
    if (text === search) return;
    typedSearch.current = text;
    updateParams({ search: text });
  };
  useEffect(() => {
    const timer = setTimeout(applySearch, 400);
    return () => clearTimeout(timer);
  }, [searchText, searchParams]);

  // The address changed from outside (header search, menu link): show it in the box
  useEffect(() => {
    if (typedSearch.current === search) {
      typedSearch.current = null;
      return;
    }
    setSearchText(search);
  }, [search]);

  const lastRequest = useRef(0);
  const fetchProducts = async () => {
    const request = ++lastRequest.current; // an older, slower answer must not replace a newer one
    try {
      setLoading(true);
      const params = {
        page,
        limit: PAGE_SIZE,
        ...(search && { search }),
        ...(category && { category }),
        ...(showLowStock && { lowStock: 'true' }),
      };
      const { data } = await productsAPI.getAll(params);
      if (request !== lastRequest.current) return;
      if (data.totalPages > 0 && page > data.totalPages) {
        updateParams({ page: data.totalPages }); // e.g. the last product of the last page was deleted
        return;
      }
      setProducts(data.data);
      setPagination({ totalPages: data.totalPages, total: data.total });
      setFailed(false);
      setLoading(false);
    } catch (error) {
      if (request !== lastRequest.current) return;
      setFailed(true);
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    try {
      await productsAPI.delete(productToDelete._id);
      toast.success('Product deleted successfully');
      setProductToDelete(null);
      fetchProducts();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to delete product');
    }
  };

  const handleViewDetails = (product) => {
    setSelectedProduct(product);
    setShowDetailModal(true);
  };

  const handleAddProduct = (e) => {
    e.preventDefault();
    if (addingBlocked) {
      toast.error('Adding products is not enabled for your organization. Contact GrowInch.');
      return;
    }
    // Check if user can add more products
    if (enforceLimit('products')) {
      navigate('products/new');
    }
  };

  const getActionItems = (product) => [
    { label: 'View Details', icon: Eye, onClick: () => handleViewDetails(product) },
    { label: 'Edit', icon: Edit, href: orgUrl(`products/${product._id}/edit`) },
    { label: 'Generate Label', icon: QrCode, href: orgUrl(`labels?product=${product._id}`) },
    { label: 'Delete', icon: Trash2, onClick: () => setProductToDelete(product), variant: 'danger' },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <PageHeader
        title={t('products.title')}
        subtitle={t('products.subtitle')}
        actions={
          <>
            {productLimit !== 0 && (
              <span className={`self-center text-sm ${addingBlocked ? 'text-danger' : 'text-secondary-500'}`}>
                {addingBlocked ? 'Adding products: not enabled' : `Product limit: ${productLimit}`}
              </span>
            )}
            {!addingBlocked && <ImportButton module="products" onImported={fetchProducts} />}
            <Button onClick={handleAddProduct} icon={Plus} disabled={addingBlocked}
              title={addingBlocked ? 'Adding products is not enabled for your organization (GrowInch)' : undefined}>
              {t('products.addProduct')}
            </Button>
          </>
        }
      />

      {/* Filters */}
      <Card padding="md">
        <div className="flex flex-col sm:flex-row gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-secondary-400 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && applySearch()}
              placeholder="Search products by name, SKU..."
              className="input pl-10"
            />
          </div>

          {/* Category Filter */}
          <select
            value={category}
            onChange={(e) => updateParams({ category: e.target.value })}
            aria-label="Category"
            className="input sm:w-44 cursor-pointer"
          >
            {categoryOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>

          {/* Low Stock Toggle */}
          <button
            type="button"
            onClick={() => updateParams({ lowStock: !showLowStock })}
            className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg font-medium text-sm transition-all whitespace-nowrap ${
              showLowStock
                ? 'bg-danger text-white shadow-sm'
                : 'bg-secondary-100 text-secondary-600 hover:bg-secondary-200'
            }`}
            aria-pressed={showLowStock}
          >
            <AlertTriangle size={16} aria-hidden="true" />
            Low Stock
          </button>
        </div>
      </Card>

      {/* Products Table */}
      <Card padding="none" className="overflow-hidden">
        {loading ? (
          <LoadingSpinner.Container className="h-64" />
        ) : failed ? (
          <EmptyState
            icon={AlertTriangle}
            title="Failed to load products"
            description="Check your connection and try again."
            action={fetchProducts}
            actionText="Try again"
          />
        ) : products.length === 0 ? (
          <EmptyState
            icon={Package}
            title={search || category || showLowStock ? "No products match your filters" : "No products found"}
            description={search || category || showLowStock ? "Try adjusting your search or filters" : "Get started by adding your first product"}
            actionText="Add Product"
            actionLink={orgUrl('products/new')}
            actionIcon={Plus}
          />
        ) : (
          <>
            {/* Phones: one card per product, nothing to swipe */}
            <ul className="md:hidden divide-y divide-secondary-100" aria-label="Products">
              {products.map((product) => (
                <li key={product._id} className="flex items-start gap-2 p-4">
                  <Link to={orgUrl(`products/${product._id}/edit`)} className="flex-1 min-w-0">
                    <p className="font-medium text-secondary break-words line-clamp-2">{product.name}</p>
                    <p className="text-xs text-secondary-500 font-mono truncate">{product.sku}</p>
                    {product.category && (
                      <p className="text-xs text-secondary-500 truncate">{categoryLabel(product.category)}</p>
                    )}
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <StockLevel product={product} />
                      <span className="font-semibold tabular-nums text-secondary truncate">{price(product.unitPrice)}</span>
                    </div>
                  </Link>
                  <div className="flex flex-col items-end gap-1 flex-shrink-0">
                    <ActionMenu items={getActionItems(product)} />
                    <StatusBadge product={product} />
                  </div>
                </li>
              ))}
            </ul>

            {/* Below xl the SKU and category move under the name, so quantity, price and actions stay in view */}
            <Table className="hidden md:block" minWidth="min-w-[600px]">
              <Table.Head>
                <Table.Row>
                  <Table.Header>Product</Table.Header>
                  <Table.Header className="max-xl:hidden">SKU</Table.Header>
                  <Table.Header className="max-xl:hidden">Category</Table.Header>
                  <Table.Header align="center">Quantity</Table.Header>
                  <Table.Header align="right" className="whitespace-nowrap">Unit Price</Table.Header>
                  <Table.Header align="center">Status</Table.Header>
                  <Table.Header align="center" className="w-16">Actions</Table.Header>
                </Table.Row>
              </Table.Head>
              <Table.Body>
                {products.map((product, index) => (
                  <Table.Row
                    key={product._id}
                    className="group hover:bg-secondary-50/50 transition-colors"
                    style={{ animationDelay: `${index * 20}ms` }}
                  >
                    <Table.Cell>
                      <Link
                        to={orgUrl(`products/${product._id}/edit`)}
                        className="flex items-center gap-3 hover:text-primary transition-colors"
                      >
                        {product.qrCode ? (
                          <img
                            src={product.qrCode}
                            alt=""
                            className="w-10 h-10 rounded-lg border border-secondary-200 bg-white p-0.5"
                          />
                        ) : (
                          <div className="w-10 h-10 flex-shrink-0 rounded-lg bg-secondary-100 flex items-center justify-center" aria-hidden="true">
                            <QrCode size={18} className="text-secondary-400" />
                          </div>
                        )}
                        <div className="min-w-0 max-w-[260px] 2xl:max-w-[420px]">
                          <p className="font-medium text-secondary group-hover:text-primary truncate transition-colors" title={product.name}>
                            {product.name}
                          </p>
                          <p className="xl:hidden text-xs text-secondary-500 truncate">
                            <span className="font-mono">{product.sku}</span>
                            {product.category && <> • <span>{categoryLabel(product.category)}</span></>}
                          </p>
                          {product.description && (
                            <p className="text-xs text-secondary-500 truncate">
                              {product.description}
                            </p>
                          )}
                        </div>
                      </Link>
                    </Table.Cell>
                    <Table.Cell className="max-xl:hidden">
                      <code className="inline-block whitespace-nowrap text-xs font-mono bg-secondary-100 text-secondary-700 px-2.5 py-1.5 rounded-md">
                        {product.sku}
                      </code>
                    </Table.Cell>
                    <Table.Cell className="max-xl:hidden">
                      {product.category ? (
                        <Badge variant="info" size="sm" className="normal-case px-3 py-1.5">
                          <span className="truncate max-w-[180px]" title={categoryLabel(product.category)}>
                            {categoryLabel(product.category)}
                          </span>
                        </Badge>
                      ) : (
                        <span className="text-secondary-400">—</span>
                      )}
                    </Table.Cell>
                    <Table.Cell align="center">
                      <StockLevel product={product} />
                    </Table.Cell>
                    <Table.Cell align="right" className="font-semibold tabular-nums text-secondary">
                      <span className="block ms-auto max-w-[160px] truncate" title={price(product.unitPrice)}>{price(product.unitPrice)}</span>
                    </Table.Cell>
                    <Table.Cell align="center">
                      <StatusBadge product={product} />
                    </Table.Cell>
                    <Table.Cell align="center">
                      <ActionMenu items={getActionItems(product)} />
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>

            {/* Pagination */}
            <Table.Pagination
              currentPage={page}
              totalPages={pagination.totalPages}
              totalItems={pagination.total}
              pageSize={PAGE_SIZE}
              onPageChange={(p) => updateParams({ page: p > 1 && p })}
            />
          </>
        )}
      </Card>

      {/* Product Detail Modal */}
      <Modal
        isOpen={showDetailModal}
        onClose={() => setShowDetailModal(false)}
        title="Product Details"
        size="xl"
      >
        {selectedProduct && (
          <div className="space-y-0">
            {/* Header Section */}
            <div className="flex gap-5 pb-5 border-b border-secondary-100">
              {/* QR Code */}
              <div className="shrink-0">
                {selectedProduct.qrCode ? (
                  <img
                    src={selectedProduct.qrCode}
                    alt="QR Code"
                    className="w-24 h-24 rounded-xl border-2 border-secondary-100 bg-white p-1.5 shadow-sm"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-xl bg-gradient-to-br from-secondary-50 to-secondary-100 flex items-center justify-center border-2 border-secondary-100">
                    <QrCode size={36} className="text-secondary-300" />
                  </div>
                )}
              </div>
              {/* Product Info */}
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-xl font-semibold text-secondary leading-tight">{selectedProduct.name}</h3>
                    <p className="text-sm text-secondary-500 mt-0.5 font-mono">{selectedProduct.sku}</p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <StatusBadge product={selectedProduct} />
                  </div>
                </div>
                {selectedProduct.description && (
                  <p className="text-sm text-secondary-500 mt-2 line-clamp-2">{selectedProduct.description}</p>
                )}
                <div className="flex flex-wrap gap-2 mt-3">
                  {selectedProduct.category && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700">
                      <Package size={12} />
                      {categoryLabel(selectedProduct.category)}
                    </span>
                  )}
                  {selectedProduct.brand && (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-secondary-100 text-secondary-600">
                      {selectedProduct.brand}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Stats Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-5 border-b border-secondary-100">
              <div className={`rounded-xl p-4 text-center ${
                selectedProduct.quantity <= selectedProduct.reorderLevel
                  ? 'bg-red-50 border border-red-100'
                  : 'bg-emerald-50 border border-emerald-100'
              }`}>
                <DetailFigure>{count(selectedProduct.quantity)}</DetailFigure>
                <p className="text-xs text-secondary-500 mt-0.5">In Stock</p>
                {selectedProduct.quantity <= selectedProduct.reorderLevel && (
                  <span className="inline-flex items-center gap-1 text-xs text-red-600 mt-1">
                    <AlertTriangle size={10} /> Low
                  </span>
                )}
              </div>
              <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 text-center">
                <DetailFigure>{price(selectedProduct.unitPrice)}</DetailFigure>
                <p className="text-xs text-secondary-500 mt-0.5">Unit Price</p>
              </div>
              <div className="bg-amber-50 border border-amber-100 rounded-xl p-4 text-center">
                <DetailFigure>{price(selectedProduct.costPrice)}</DetailFigure>
                <p className="text-xs text-secondary-500 mt-0.5">Cost Price</p>
              </div>
              <div className="bg-purple-50 border border-purple-100 rounded-xl p-4 text-center">
                <DetailFigure>{price((selectedProduct.unitPrice || 0) * selectedProduct.quantity)}</DetailFigure>
                <p className="text-xs text-secondary-500 mt-0.5">Stock Value</p>
              </div>
            </div>

            {/* Details Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-5">
              {/* Left Column */}
              <div className="space-y-4">
                <h4 className="text-xs font-semibold text-secondary-400 uppercase tracking-wider">Product Information</h4>
                <div className="space-y-3">
                  <DetailRow label={`${itemCodeLabel()}`} value={selectedProduct.hsnCode || '-'} />
                  <DetailRow label="Unit" value={selectedProduct.unit || 'PCS'} />
                  <DetailRow label="Model Number" value={selectedProduct.modelNumber || '-'} />
                  <DetailRow label="Manufacturer" value={selectedProduct.manufacturer?.name || '-'} />
                  <DetailRow label="Country of Origin" value={selectedProduct.manufacturer?.country || selectedProduct.countryOfOrigin || '-'} />
                </div>
              </div>

              {/* Right Column */}
              <div className="space-y-4">
                <h4 className="text-xs font-semibold text-secondary-400 uppercase tracking-wider">Stock & Pricing</h4>
                <div className="space-y-3">
                  <DetailRow label="Reorder Level" value={selectedProduct.reorderLevel} />
                  <DetailRow
                    label="Location"
                    value={selectedProduct.location
                      ? [selectedProduct.location.warehouse, selectedProduct.location.zone, selectedProduct.location.shelf, selectedProduct.location.rack, selectedProduct.location.bin].filter(Boolean).join(' → ') || '-'
                      : '-'
                    }
                  />
                  <DetailRow label={`Tax Rate (${taxName()})`} value={`${selectedProduct.taxRate ?? defaultTaxRate()}%`} />
                  <DetailRow label="Batch Number" value={selectedProduct.batchNumber || '-'} />
                  <DetailRow
                    label="Expiry Date"
                    value={selectedProduct.expiryDate ? new Date(selectedProduct.expiryDate).toLocaleDateString(loc(), { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}
                  />
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between pt-4 border-t border-secondary-100 text-xs text-secondary-400">
              <span>Created {new Date(selectedProduct.createdAt).toLocaleDateString(loc(), { day: '2-digit', month: 'short', year: 'numeric' })}</span>
              <span>Last updated {new Date(selectedProduct.updatedAt).toLocaleDateString(loc(), { day: '2-digit', month: 'short', year: 'numeric' })}</span>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete confirmation */}
      <ConfirmDialog
        isOpen={Boolean(productToDelete)}
        onClose={() => setProductToDelete(null)}
        onConfirm={handleDelete}
        title="Delete Product"
        confirmText="Delete"
      >
        <p className="text-sm text-secondary-600">Are you sure you want to delete this product?</p>
        <p className="mt-3 font-medium text-secondary break-words" translate="no">{productToDelete?.name}</p>
        <p className="text-sm text-secondary-500 font-mono" translate="no">{productToDelete?.sku}</p>
      </ConfirmDialog>

      {/* Upgrade Modal */}
      <UpgradeModal
        isOpen={upgradeModal.isOpen}
        onClose={closeUpgradeModal}
        limitType={upgradeModal.limitType}
        currentUsage={upgradeModal.currentUsage}
        limit={upgradeModal.limit}
        feature={upgradeModal.feature}
      />
    </div>
  );
};

const StatusBadge = ({ product }) => (
  <Badge variant={product.isActive ? 'success' : 'gray'} size="sm">
    {product.isActive ? 'Active' : 'Inactive'}
  </Badge>
);

// Quantity, coloured by how close it is to the reorder level
const StockLevel = ({ product }) => {
  const low = product.quantity <= product.reorderLevel;
  const color = low ? 'text-danger' : product.quantity <= product.reorderLevel * 2 ? 'text-warning-dark' : 'text-secondary';
  return (
    <span className={`inline-flex items-center gap-1.5 font-medium max-w-[140px] ${color}`}>
      <span className="truncate" title={count(product.quantity)}>{count(product.quantity)}</span>
      <span className="md:hidden text-xs font-normal">{(product.unit || 'PCS').toLowerCase()}</span>
      {low && <AlertTriangle size={14} className="flex-shrink-0 text-danger" aria-label="Low stock warning" />}
    </span>
  );
};

const DetailFigure = ({ children }) => (
  <p className="text-lg lg:text-xl font-bold text-secondary truncate" title={[].concat(children).join('')}>{children}</p>
);

// Helper component for detail rows
const DetailRow = ({ label, value }) => (
  <div className="flex items-center justify-between py-2 border-b border-secondary-50 last:border-0">
    <span className="text-sm text-secondary-500">{label}</span>
    <span className="text-sm font-medium text-secondary text-right">{value}</span>
  </div>
);

export default Products;
