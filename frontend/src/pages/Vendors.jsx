import { useState, useEffect } from 'react';
import { ImportButton } from '../components/ImportModal';
import {
  Plus,
  Building2,
  Edit,
  Trash2,
  Mail,
  Phone,
  MapPin,
  X,
  Search,
  ChevronLeft,
  ChevronRight,
  Loader2,
  MoreVertical,
  Package,
} from 'lucide-react';
import { customersAPI } from '../services/api';
import toast from 'react-hot-toast';
import useModal from '../hooks/useModal';
import { pincodeMaxLength, taxIdMaxLength, validateCustomerForm } from '../utils/validation';
import {
  PageHeader,
  Card,
  Button,
  Modal,
  ConfirmDialog,
  Input,
  Textarea,
  LoadingSpinner,
  EmptyState,
} from '../components/ui';

import { loc, taxIdLabel, taxName, postalLabel } from '../utils/country';

// Address is stored in billingAddress; the form and list use flat fields
const withFlatAddress = (list) => (Array.isArray(list) ? list : []).map((c) => ({ ...c, address: c.billingAddress?.street ?? c.address ?? '', city: c.billingAddress?.city ?? c.city ?? '', state: c.billingAddress?.state ?? c.state ?? '', pincode: c.billingAddress?.pincode ?? c.pincode ?? '' }));
const Vendors = () => {
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [activeMenu, setActiveMenu] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [editingVendor, setEditingVendor] = useState(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const [duplicate, setDuplicate] = useState(null);

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    gstNumber: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    notes: '',
  });

  useEffect(() => {
    fetchVendors();
  }, [pagination.page]);

  // Debounced search - filter as you type after 400ms delay
  useEffect(() => {
    const timer = setTimeout(() => {
      if (search !== undefined) {
        fetchVendors();
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [search]);

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = () => setActiveMenu(null);
    if (activeMenu) {
      document.addEventListener('click', handleClickOutside);
      return () => document.removeEventListener('click', handleClickOutside);
    }
  }, [activeMenu]);

  const fetchVendors = async () => {
    try {
      setLoading(true);
      const params = {
        page: pagination.page,
        limit: 20,
        isVendor: 'true',
        ...(search && { search }),
      };
      const response = await customersAPI.getAll(params);
      setVendors(withFlatAddress(response.data.data));
      setPagination({
        page: response.data.currentPage,
        totalPages: response.data.totalPages,
        total: response.data.total,
      });
    } catch (error) {
      toast.error('Failed to load vendors');
    } finally {
      setLoading(false);
    }
  };

  const openModal = (vendor = null) => {
    if (vendor) {
      setEditingVendor(vendor);
      setFormData({
        name: vendor.name || '',
        email: vendor.email || '',
        phone: vendor.phone || '',
        gstNumber: vendor.gstNumber || '',
        address: vendor.address || '',
        city: vendor.city || '',
        state: vendor.state || '',
        pincode: vendor.pincode || '',
        notes: vendor.notes || '',
      });
    } else {
      setEditingVendor(null);
      setFormData({
        name: '',
        email: '',
        phone: '',
        gstNumber: '',
        address: '',
        city: '',
        state: '',
        pincode: '',
        notes: '',
      });
    }
    setErrors({});
    setShowModal(true);
    setActiveMenu(null);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingVendor(null);
  };

  // Modal behavior (Escape key, backdrop click)
  const { handleBackdropClick } = useModal(showModal && !duplicate, closeModal);

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Validate form
    const validation = validateCustomerForm(formData);
    if (!validation.isValid) {
      const [field, message] = Object.entries(validation.errors)[0];
      setErrors(validation.errors);
      toast.error(message);
      document.getElementById(field)?.focus();
      return;
    }
    setErrors({});

    if (!editingVendor) {
      setSaving(true);
      const existing = await findDuplicate();
      setSaving(false);
      if (existing) { setDuplicate(existing); return; }
    }
    await saveVendor();
  };

  /** A vendor with the same name and the same phone, email or tax number (or none of them) */
  const findDuplicate = async () => {
    const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
    try {
      const { data } = await customersAPI.getAll({ isVendor: 'true', search: formData.name.trim(), limit: 100 });
      return data.data.find((v) => same(v.name, formData.name) && (
        ['phone', 'email', 'gstNumber'].some((f) => formData[f] && same(v[f], formData[f]))
        || ['phone', 'email', 'gstNumber'].every((f) => same(v[f], formData[f]))
      )) || null;
    } catch {
      return null; // the check is a help only: saving still works without it
    }
  };

  const saveVendor = async () => {
    try {
      setSaving(true);
      if (editingVendor) {
        await customersAPI.update(editingVendor._id, formData);
        toast.success('Vendor updated successfully');
      } else {
        await customersAPI.create({ ...formData, isVendor: true });
        toast.success('Vendor added successfully');
      }
      closeModal();
      fetchVendors();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to save vendor');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this vendor?')) return;

    try {
      await customersAPI.delete(id);
      toast.success('Vendor deleted successfully');
      fetchVendors();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to delete vendor');
    }
    setActiveMenu(null);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <PageHeader
        title="Vendors"
        description="Manage your raw material suppliers and vendors"
      >
        <ImportButton module="vendors" onImported={fetchVendors} />
        <Button onClick={() => openModal()} icon={Plus}>
          Add Vendor
        </Button>
      </PageHeader>

      {/* Search */}
      <Card padding="md">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-secondary-400 pointer-events-none" size={18} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vendors by name, email, or phone..."
            className="input pl-11"
          />
        </div>
      </Card>

      {/* Vendors Grid */}
      {loading ? (
        <LoadingSpinner.Container className="h-64" />
      ) : vendors.length === 0 ? (
        <Card>
          <EmptyState
            icon={Building2}
            title={search ? "No vendors match your search" : "No vendors found"}
            description={search ? "Try a different search term" : "Add your first vendor to get started"}
            actionText="Add Vendor"
            actionOnClick={() => openModal()}
            actionIcon={Plus}
          />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
            {vendors.map((vendor, index) => (
              <Card
                key={vendor._id}
                padding="lg"
                className="group hover:shadow-card-hover transition-all duration-200"
                style={{ animationDelay: `${index * 30}ms` }}
              >
                <div className="flex items-start justify-between gap-2 mb-4">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-11 h-11 bg-primary-50 rounded-xl flex items-center justify-center flex-shrink-0 transition-transform group-hover:scale-105">
                      <Building2 className="text-primary" size={20} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold text-secondary line-clamp-2 break-words" title={vendor.name}>{vendor.name}</h3>
                      {vendor.gstNumber && (
                        <p className="text-xs text-secondary-500 font-mono truncate" title={`${taxName()}: ${vendor.gstNumber}`}>{taxName()}: {vendor.gstNumber}</p>
                      )}
                    </div>
                  </div>
                  <div className="relative flex-shrink-0">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveMenu(activeMenu === vendor._id ? null : vendor._id);
                      }}
                      className="p-2 hover:bg-secondary-100 rounded-lg transition-colors"
                      aria-label="Vendor actions"
                    >
                      <MoreVertical size={16} className="text-secondary-500" />
                    </button>
                    {activeMenu === vendor._id && (
                      <div className="absolute right-0 mt-1 w-40 bg-white rounded-xl shadow-lg border border-secondary-100 py-1.5 z-dropdown animate-scale-in origin-top-right">
                        <button
                          onClick={() => openModal(vendor)}
                          className="flex items-center gap-2.5 w-full px-4 py-2 text-sm text-secondary-700 hover:bg-secondary-50 transition-colors"
                        >
                          <Edit size={15} />
                          Edit
                        </button>
                        <button
                          onClick={() => handleDelete(vendor._id)}
                          className="flex items-center gap-2.5 w-full px-4 py-2 text-sm text-danger hover:bg-danger-light transition-colors"
                        >
                          <Trash2 size={15} />
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-2.5 text-sm">
                  {vendor.email && (
                    <a
                      href={`mailto:${vendor.email}`}
                      className="flex items-center gap-2.5 text-secondary-600 hover:text-primary transition-colors"
                    >
                      <Mail size={15} className="text-secondary-400 flex-shrink-0" />
                      <span className="truncate">{vendor.email}</span>
                    </a>
                  )}
                  {vendor.phone && (
                    <a
                      href={`tel:${vendor.phone}`}
                      className="flex items-center gap-2.5 text-secondary-600 hover:text-primary transition-colors"
                    >
                      <Phone size={15} className="text-secondary-400 flex-shrink-0" />
                      <span>{vendor.phone}</span>
                    </a>
                  )}
                  {(vendor.city || vendor.state) && (
                    <div className="flex items-center gap-2.5 text-secondary-600">
                      <MapPin size={15} className="text-secondary-400 flex-shrink-0" />
                      <span>
                        {vendor.city && vendor.city}
                        {vendor.city && vendor.state && ', '}
                        {vendor.state}
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-4 border-t border-secondary-100 flex items-center justify-between">
                  <time className="text-xs text-secondary-400" dateTime={vendor.createdAt}>
                    Added {new Date(vendor.createdAt).toLocaleDateString(loc(), {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric'
                    })}
                  </time>
                  <span className="inline-flex items-center gap-1 text-xs text-primary font-medium">
                    <Package size={12} />
                    Supplier
                  </span>
                </div>
              </Card>
            ))}
          </div>

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between bg-white rounded-xl border border-secondary-200 px-4 py-3">
              <p className="text-sm text-secondary-500">
                <span className="font-medium text-secondary">{(pagination.page - 1) * 20 + 1}–{Math.min(pagination.page * 20, pagination.total)}</span>
                {' / '}
                <span className="font-medium text-secondary">{pagination.total}</span>
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPagination({ ...pagination, page: pagination.page - 1 })}
                  disabled={pagination.page === 1}
                  icon={ChevronLeft}
                >
                  Previous
                </Button>
                <span className="px-4 py-2 text-sm font-medium text-secondary">
                  {pagination.page} / {pagination.totalPages}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPagination({ ...pagination, page: pagination.page + 1 })}
                  disabled={pagination.page === pagination.totalPages}
                >
                  Next
                  <ChevronRight size={16} className="ml-1" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Add/Edit Modal */}
      {showModal && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-modal p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          onClick={handleBackdropClick}
        >
          <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl animate-scale-in">
            <div className="flex items-center justify-between p-6 border-b border-secondary-100 sticky top-0 bg-white rounded-t-2xl">
              <h2 className="text-xl font-heading font-semibold text-secondary">
                {editingVendor ? 'Edit Vendor' : 'Add Vendor'}
              </h2>
              <button
                onClick={closeModal}
                className="p-2 hover:bg-secondary-100 rounded-lg transition-colors"
                aria-label="Close modal"
              >
                <X size={20} className="text-secondary-500" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="md:col-span-2">
                  <label htmlFor="name" className="label">Vendor Name *</label>
                  <input
                    id="name"
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="input"
                    placeholder="Enter vendor name"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="email" className="label">Email</label>
                  <input
                    id="email"
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="input"
                    placeholder="vendor@example.com"
                    aria-invalid={Boolean(errors.email)}
                  />
                  {errors.email && <p className="mt-1 text-sm text-danger" role="alert">{errors.email}</p>}
                </div>

                <div>
                  <label htmlFor="phone" className="label">Phone</label>
                  <input
                    id="phone"
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="input"
                    placeholder="Phone"
                    aria-invalid={Boolean(errors.phone)}
                  />
                  {errors.phone && <p className="mt-1 text-sm text-danger" role="alert">{errors.phone}</p>}
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="gstNumber" className="label">{taxIdLabel()}</label>
                  <input
                    id="gstNumber"
                    type="text"
                    value={formData.gstNumber}
                    onChange={(e) => setFormData({ ...formData, gstNumber: e.target.value.toUpperCase() })}
                    className="input font-mono"
                    placeholder="Tax registration number"
                    maxLength={taxIdMaxLength()}
                    aria-invalid={Boolean(errors.gstNumber)}
                  />
                  {errors.gstNumber && <p className="mt-1 text-sm text-danger" role="alert">{errors.gstNumber}</p>}
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="address" className="label">Address</label>
                  <textarea
                    id="address"
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    rows={2}
                    className="input resize-none"
                    placeholder="Street address"
                  />
                </div>

                <div>
                  <label htmlFor="city" className="label">City</label>
                  <input
                    id="city"
                    type="text"
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    className="input"
                    placeholder="City"
                  />
                </div>

                <div>
                  <label htmlFor="state" className="label">State</label>
                  <input
                    id="state"
                    type="text"
                    value={formData.state}
                    onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                    className="input"
                    placeholder="State"
                  />
                </div>

                <div>
                  <label htmlFor="pincode" className="label">{postalLabel()}</label>
                  <input
                    id="pincode"
                    type="text"
                    value={formData.pincode}
                    onChange={(e) => setFormData({ ...formData, pincode: e.target.value })}
                    className="input"
                    placeholder={postalLabel()}
                    maxLength={pincodeMaxLength()}
                    aria-invalid={Boolean(errors.pincode)}
                  />
                  {errors.pincode && <p className="mt-1 text-sm text-danger" role="alert">{errors.pincode}</p>}
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="notes" className="label">Notes</label>
                  <textarea
                    id="notes"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    rows={2}
                    className="input resize-none"
                    placeholder="Additional notes about the vendor..."
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-secondary-100">
                <Button type="button" variant="secondary" onClick={closeModal}>
                  Cancel
                </Button>
                <Button type="submit" loading={saving}>
                  {editingVendor ? 'Update Vendor' : 'Add Vendor'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(duplicate)}
        onClose={() => setDuplicate(null)}
        onConfirm={async () => { setDuplicate(null); await saveVendor(); }}
        title="Vendor already exists"
        confirmText="Save anyway"
        confirmVariant="primary"
      >
        <p className="text-sm text-secondary-600">There is already a vendor with these details:</p>
        <p className="mt-3 font-medium text-secondary break-words">{duplicate?.name}</p>
        <p className="text-sm text-secondary-500">{[duplicate?.phone, duplicate?.email].filter(Boolean).join(' • ')}</p>
      </ConfirmDialog>
    </div>
  );
};

export default Vendors;
