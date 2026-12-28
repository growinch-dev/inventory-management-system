import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ImportButton } from '../components/ImportModal';
import {
  Plus,
  Users,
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
  FileText,
} from 'lucide-react';
import { customersAPI } from '../services/api';
import toast from 'react-hot-toast';
import { cleanPincode, pincodeMaxLength, taxIdMaxLength, validateCustomerForm } from '../utils/validation';
import useModal from '../hooks/useModal';
import {
  PageHeader,
  Card,
  Button,
  Modal,
  Input,
  Textarea,
  LoadingSpinner,
  EmptyState,
} from '../components/ui';
import { useLanguage } from '../context/LanguageContext';

import { loc, taxIdLabel, taxName, postalLabel } from '../utils/country';

// Address is stored in billingAddress; the form and list use flat fields
const withFlatAddress = (list) => (Array.isArray(list) ? list : []).map((c) => ({ ...c, address: c.billingAddress?.street ?? c.address ?? '', city: c.billingAddress?.city ?? c.city ?? '', state: c.billingAddress?.state ?? c.state ?? '', pincode: c.billingAddress?.pincode ?? c.pincode ?? '' }));
const Customers = () => {
  const { t } = useLanguage();
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  // the header search opens this page with ?search=<customer>
  const [searchParams] = useSearchParams();
  const linkedSearch = searchParams.get('search') || '';
  const [search, setSearch] = useState(linkedSearch);
  useEffect(() => setSearch(linkedSearch), [linkedSearch]);
  const [activeMenu, setActiveMenu] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [saving, setSaving] = useState(false);

  const emptyForm = {
    name: '',
    email: '',
    phone: '',
    gstNumber: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    notes: '',
    referral: { name: '', phone: '', type: '', notes: '' },
  };

  const [formData, setFormData] = useState(emptyForm);
  const [validationErrors, setValidationErrors] = useState({});

  // Define closeModal first so it can be used in useModal
  const closeModal = () => {
    setShowModal(false);
    setEditingCustomer(null);
    setValidationErrors({});
  };

  // Modal behavior (Escape key, backdrop click)
  const { handleBackdropClick } = useModal(showModal, closeModal);

  useEffect(() => {
    fetchCustomers();
  }, [pagination.page]);

  // Debounced search - filter as you type after 400ms delay
  useEffect(() => {
    const timer = setTimeout(() => {
      if (search !== undefined) {
        fetchCustomers();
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

  const fetchCustomers = async () => {
    try {
      setLoading(true);
      const params = {
        page: pagination.page,
        limit: 20,
        isVendor: 'false', // vendors have their own page
        ...(search && { search }),
      };
      const response = await customersAPI.getAll(params);
      setCustomers(withFlatAddress(response.data.data));
      setPagination({
        page: response.data.currentPage,
        totalPages: response.data.totalPages,
        total: response.data.total,
      });
    } catch (error) {
      toast.error('Failed to load customers');
    } finally {
      setLoading(false);
    }
  };

  const openModal = (customer = null) => {
    if (customer) {
      setEditingCustomer(customer);
      setFormData({
        name: customer.name || '',
        email: customer.email || '',
        phone: customer.phone || '',
        gstNumber: customer.gstNumber || '',
        address: customer.address || '',
        city: customer.city || '',
        state: customer.state || '',
        pincode: customer.pincode || '',
        notes: customer.notes || '',
        referral: {
          name: customer.referral?.name || '',
          phone: customer.referral?.phone || '',
          type: customer.referral?.type || '',
          notes: customer.referral?.notes || '',
        },
      });
    } else {
      setEditingCustomer(null);
      setFormData(emptyForm);
    }
    setShowModal(true);
    setActiveMenu(null);
    setValidationErrors({});
  };

  // Clear validation error when field is edited
  const handleFieldChange = (field, value) => {
    setFormData({ ...formData, [field]: value });
    if (validationErrors[field]) {
      setValidationErrors({ ...validationErrors, [field]: undefined });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Validate form
    const validation = validateCustomerForm(formData);
    if (!validation.isValid) {
      setValidationErrors(validation.errors);
      // Show first error as toast
      const firstError = Object.values(validation.errors)[0];
      toast.error(firstError);
      return;
    }
    setValidationErrors({});

    try {
      setSaving(true);
      if (editingCustomer) {
        await customersAPI.update(editingCustomer._id, formData);
        toast.success('Customer updated successfully');
      } else {
        await customersAPI.create(formData);
        toast.success('Customer created successfully');
      }
      closeModal();
      fetchCustomers();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to save customer');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this customer?')) return;

    try {
      await customersAPI.delete(id);
      toast.success('Customer deleted successfully');
      fetchCustomers();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to delete customer');
    }
    setActiveMenu(null);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <PageHeader
        title={t('customers.title')}
        subtitle={t('customers.subtitle')}
        actions={
          <>
            <ImportButton module="customers" onImported={fetchCustomers} />
            <Button onClick={() => openModal()} icon={Plus}>
              {t('customers.addCustomer')}
            </Button>
          </>
        }
      />

      {/* Search */}
      <Card padding="md">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-secondary-400 pointer-events-none" size={18} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customers by name, email, or phone..."
            className="input pl-11"
          />
        </div>
      </Card>

      {/* Customers Grid */}
      {loading ? (
        <LoadingSpinner.Container className="h-64" />
      ) : customers.length === 0 ? (
        <Card>
          <EmptyState
            icon={Users}
            title={search ? "No customers match your search" : "No customers found"}
            description={search ? "Try a different search term" : "Add your first customer to get started"}
            actionText="Add Customer"
            actionOnClick={() => openModal()}
            actionIcon={Plus}
          />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {customers.map((customer, index) => (
              <Card
                key={customer._id}
                padding="lg"
                className="group hover:shadow-card-hover transition-all duration-200"
                style={{ animationDelay: `${index * 30}ms` }}
              >
                <div className="flex items-start justify-between gap-2 mb-4">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-11 h-11 bg-primary-50 rounded-xl flex items-center justify-center flex-shrink-0 transition-transform group-hover:scale-105">
                      <span className="text-primary font-bold text-lg">
                        {customer.name?.charAt(0).toUpperCase()}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold text-secondary truncate max-w-full" title={customer.name}>{customer.name}</h3>
                      {customer.gstNumber && (
                        <p className="text-xs text-secondary-500 font-mono truncate" title={`${taxName()}: ${customer.gstNumber}`}>{taxName()}: {customer.gstNumber}</p>
                      )}
                    </div>
                  </div>
                  <div className="relative flex-shrink-0">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveMenu(activeMenu === customer._id ? null : customer._id);
                      }}
                      className="p-2 hover:bg-secondary-100 rounded-lg transition-colors"
                      aria-label="Customer actions"
                    >
                      <MoreVertical size={16} className="text-secondary-500" />
                    </button>
                    {activeMenu === customer._id && (
                      <div className="absolute right-0 mt-1 w-40 bg-white rounded-xl shadow-lg border border-secondary-100 py-1.5 z-dropdown animate-scale-in origin-top-right">
                        <button
                          onClick={() => openModal(customer)}
                          className="flex items-center gap-2.5 w-full px-4 py-2 text-sm text-secondary-700 hover:bg-secondary-50 transition-colors"
                        >
                          <Edit size={15} />
                          Edit
                        </button>
                        <button
                          onClick={() => handleDelete(customer._id)}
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
                  {customer.email && (
                    <a
                      href={`mailto:${customer.email}`}
                      className="flex items-center gap-2.5 text-secondary-600 hover:text-primary transition-colors"
                    >
                      <Mail size={15} className="text-secondary-400 flex-shrink-0" />
                      <span className="truncate">{customer.email}</span>
                    </a>
                  )}
                  {customer.phone && (
                    <a
                      href={`tel:${customer.phone}`}
                      className="flex items-center gap-2.5 text-secondary-600 hover:text-primary transition-colors"
                    >
                      <Phone size={15} className="text-secondary-400 flex-shrink-0" />
                      <span>{customer.phone}</span>
                    </a>
                  )}
                  {(customer.city || customer.state) && (
                    <div className="flex items-center gap-2.5 text-secondary-600">
                      <MapPin size={15} className="text-secondary-400 flex-shrink-0" />
                      <span>
                        {customer.city && customer.city}
                        {customer.city && customer.state && ', '}
                        {customer.state}
                      </span>
                    </div>
                  )}
                  {customer.referral?.name && (
                    <div className="flex items-center gap-2.5 text-secondary-600">
                      <Users size={15} className="text-secondary-400 flex-shrink-0" />
                      <span className="truncate" title={`Referred by ${customer.referral.name}`}>
                        Referred by {customer.referral.name}
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-4 border-t border-secondary-100 flex items-center justify-between">
                  <time className="text-xs text-secondary-400" dateTime={customer.createdAt}>
                    Added {new Date(customer.createdAt).toLocaleDateString(loc(), {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric'
                    })}
                  </time>
                  <span className="inline-flex items-center gap-1 text-xs text-primary font-medium">
                    <FileText size={12} />
                    {customer.totalInvoices || 0} invoices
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
                {editingCustomer ? 'Edit Customer' : 'Add Customer'}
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
                  <label htmlFor="name" className="label">Customer Name *</label>
                  <input
                    id="name"
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="input"
                    placeholder="Enter customer name"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="email" className="label">Email</label>
                  <input
                    id="email"
                    type="email"
                    value={formData.email}
                    onChange={(e) => handleFieldChange('email', e.target.value)}
                    className={`input ${validationErrors.email ? 'input-error' : ''}`}
                    placeholder="customer@example.com"
                    aria-invalid={!!validationErrors.email}
                  />
                  {validationErrors.email && (
                    <p className="mt-1 text-sm text-danger">{validationErrors.email}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="phone" className="label">Phone</label>
                  <input
                    id="phone"
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => handleFieldChange('phone', e.target.value)}
                    className={`input ${validationErrors.phone ? 'input-error' : ''}`}
                    placeholder="Phone"
                    aria-invalid={!!validationErrors.phone}
                  />
                  {validationErrors.phone && (
                    <p className="mt-1 text-sm text-danger">{validationErrors.phone}</p>
                  )}
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="gstNumber" className="label">{taxIdLabel()}</label>
                  <input
                    id="gstNumber"
                    type="text"
                    value={formData.gstNumber}
                    onChange={(e) => handleFieldChange('gstNumber', e.target.value.toUpperCase())}
                    className={`input font-mono ${validationErrors.gstNumber ? 'input-error' : ''}`}
                    placeholder="Tax registration number"
                    maxLength={taxIdMaxLength()}
                    aria-invalid={!!validationErrors.gstNumber}
                  />
                  {validationErrors.gstNumber && (
                    <p className="mt-1 text-sm text-danger">{validationErrors.gstNumber}</p>
                  )}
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
                    onChange={(e) => handleFieldChange('pincode', cleanPincode(e.target.value))}
                    className={`input ${validationErrors.pincode ? 'input-error' : ''}`}
                    placeholder={postalLabel()}
                    maxLength={pincodeMaxLength()}
                    inputMode="numeric"
                    aria-invalid={!!validationErrors.pincode}
                  />
                  {validationErrors.pincode && (
                    <p className="mt-1 text-sm text-danger">{validationErrors.pincode}</p>
                  )}
                </div>

                {/* Referral — who brought this customer */}
                <div className="md:col-span-2 pt-2 mt-1 border-t border-secondary-100">
                  <h3 className="text-sm font-semibold text-secondary mb-1">Referral Details</h3>
                  <p className="text-xs text-secondary-400 mb-3">Who referred / brought this customer (optional)</p>
                </div>

                <div>
                  <label htmlFor="referralName" className="label">Referred By (Name)</label>
                  <input
                    id="referralName"
                    type="text"
                    value={formData.referral.name}
                    onChange={(e) => setFormData({ ...formData, referral: { ...formData.referral, name: e.target.value } })}
                    className="input"
                    placeholder="Name of the person who referred"
                  />
                </div>

                <div>
                  <label htmlFor="referralPhone" className="label">Referrer Phone</label>
                  <input
                    id="referralPhone"
                    type="tel"
                    value={formData.referral.phone}
                    onChange={(e) => {
                      setFormData({ ...formData, referral: { ...formData.referral, phone: e.target.value } });
                      if (validationErrors.referralPhone) {
                        setValidationErrors({ ...validationErrors, referralPhone: undefined });
                      }
                    }}
                    className={`input ${validationErrors.referralPhone ? 'input-error' : ''}`}
                    placeholder="Phone"
                    aria-invalid={!!validationErrors.referralPhone}
                  />
                  {validationErrors.referralPhone && (
                    <p className="mt-1 text-sm text-danger">{validationErrors.referralPhone}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="referralType" className="label">Referrer Type</label>
                  <select
                    id="referralType"
                    value={formData.referral.type}
                    onChange={(e) => setFormData({ ...formData, referral: { ...formData.referral, type: e.target.value } })}
                    className="input"
                  >
                    <option value="">Select type</option>
                    <option value="customer">Existing Customer</option>
                    <option value="employee">Employee</option>
                    <option value="agent">Agent / Dealer</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="referralNotes" className="label">Referral Note</label>
                  <input
                    id="referralNotes"
                    type="text"
                    value={formData.referral.notes}
                    onChange={(e) => setFormData({ ...formData, referral: { ...formData.referral, notes: e.target.value } })}
                    className="input"
                    placeholder="e.g. commission promised, relation"
                  />
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="notes" className="label">Notes</label>
                  <textarea
                    id="notes"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    rows={2}
                    className="input resize-none"
                    placeholder="Additional notes about the customer..."
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-secondary-100">
                <Button type="button" variant="secondary" onClick={closeModal}>
                  Cancel
                </Button>
                <Button type="submit" loading={saving}>
                  {editingCustomer ? 'Update Customer' : 'Add Customer'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Customers;
