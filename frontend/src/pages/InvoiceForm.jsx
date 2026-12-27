import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useOrgSlug } from '../hooks/useOrgSlug';
import {
  Trash2,
  Search,
  QrCode,
  Calculator,
  Send,
  Save,
} from 'lucide-react';
import { invoicesAPI, customersAPI, productsAPI } from '../services/api';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import {
  PageHeader,
  Card,
  Button,
  Input,
  Select,
  Textarea,
  Table,
  LoadingSpinner,
  EmptyState,
} from '../components/ui';

import { curAmt, money, defaultTaxRate, itemCodeLabel, loc, splitTax, taxName, taxRateOptions } from '../utils/country';
const InvoiceForm = () => {
  const { id } = useParams();
  const { navigate, orgUrl } = useOrgSlug();
  const isEdit = Boolean(id);
  const [errors, setErrors] = useState({});

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [showProductDropdown, setShowProductDropdown] = useState(false);

  const [formData, setFormData] = useState({
    customer: '',
    customerName: '',
    invoiceDate: new Date().toISOString().split('T')[0],
    dueDate: '',
    items: [],
    notes: '',
    terms: 'Payment due within 30 days of invoice date.',
    taxType: splitTax() ? 'gst' : 'igst', // India: gst (CGST+SGST) or igst; other countries: one tax
  });

  const [totals, setTotals] = useState({
    subtotal: 0,
    cgst: 0,
    sgst: 0,
    igst: 0,
    grandTotal: 0,
  });

  useEffect(() => {
    if (isEdit) {
      fetchInvoice();
    }
    fetchCustomers();
    fetchProducts();
  }, [id]);

  useEffect(() => {
    calculateTotals();
  }, [formData.items, formData.taxType]);

  const fetchInvoice = async () => {
    try {
      setLoading(true);
      const response = await invoicesAPI.getOne(id);
      const invoice = response.data.data;
      setFormData({
        customer: invoice.customerRef?._id || invoice.customerRef || '',
        customerName: invoice.customer?.name || '',
        invoiceDate: new Date(invoice.invoiceDate).toISOString().split('T')[0],
        dueDate: invoice.dueDate ? new Date(invoice.dueDate).toISOString().split('T')[0] : '',
        items: invoice.items.map((item) => ({
          product: item.product?._id || item.product || '',
          productName: item.productName || item.name || '',
          hsn: item.hsnCode || item.hsn || '',
          quantity: item.quantity,
          unitPrice: item.rate ?? item.unitPrice ?? 0,
          taxRate: item.taxRate,
          total: item.taxableAmount ?? item.quantity * (item.rate ?? 0),
        })),
        notes: invoice.notes || '',
        terms: invoice.termsAndConditions || invoice.terms || '',
        taxType: !splitTax() || (invoice.taxBreakdown?.igst?.amount || invoice.igst || 0) > 0 ? 'igst' : 'gst',
      });
    } catch (error) {
      toast.error('Failed to load invoice');
      navigate('invoices');
    } finally {
      setLoading(false);
    }
  };

  const fetchCustomers = async () => {
    try {
      const response = await customersAPI.getAll({ limit: 100, isVendor: 'false' });
      setCustomers(response.data.data);
    } catch (error) {
      console.error('Failed to fetch customers');
    }
  };

  const fetchProducts = async () => {
    try {
      const response = await productsAPI.getAll({ limit: 100 });
      setProducts(response.data.data);
    } catch (error) {
      console.error('Failed to fetch products');
    }
  };

  // Round to 2 decimal places
  const round2 = (num) => Math.round((num + Number.EPSILON) * 100) / 100;

  const calculateTotals = () => {
    const subtotal = round2(formData.items.reduce((sum, item) => sum + (item.total || 0), 0));
    const taxAmount = round2(formData.items.reduce((sum, item) => {
      const itemTax = (item.total || 0) * ((item.taxRate || 0) / 100);
      return sum + itemTax;
    }, 0));

    let cgst = 0, sgst = 0, igst = 0;
    if (formData.taxType === 'igst') {
      igst = round2(taxAmount);
    } else {
      cgst = round2(taxAmount / 2);
      sgst = round2(taxAmount / 2);
    }

    setTotals({
      subtotal,
      cgst,
      sgst,
      igst,
      grandTotal: round2(subtotal + taxAmount),
    });
  };

  // Intra-state (CGST+SGST) when the customer is in the company's state; IGST otherwise.
  const sameStateAsCompany = (customer) => {
    const companyState = (useAuthStore.getState().tenant?.address?.state || '').trim().toLowerCase();
    const customerState = (customer.billingAddress?.state || customer.state || '').trim().toLowerCase();
    return !companyState || !customerState || companyState === customerState;
  };

  const handleCustomerSelect = (customer) => {
    setFormData({
      ...formData,
      customer: customer._id,
      customerName: customer.name,
      taxType: splitTax() && sameStateAsCompany(customer) ? 'gst' : 'igst',
    });
    setShowCustomerDropdown(false);
    setCustomerSearch('');
  };

  const handleProductAdd = (product) => {
    const existingIndex = formData.items.findIndex((item) => item.product === product._id);

    if (existingIndex >= 0) {
      const updatedItems = [...formData.items];
      updatedItems[existingIndex].quantity += 1;
      updatedItems[existingIndex].total =
        updatedItems[existingIndex].quantity * updatedItems[existingIndex].unitPrice;
      setFormData({ ...formData, items: updatedItems });
    } else {
      const newItem = {
        product: product._id,
        productName: product.name,
        hsn: product.hsnCode || '',
        quantity: 1,
        unitPrice: Number(product.unitPrice ?? product.sellingPrice ?? 0),
        taxRate: product.taxRate ?? defaultTaxRate(), // the product's own rate (0% stays 0%)
        total: Number(product.unitPrice ?? product.sellingPrice ?? 0),
      };
      setFormData({ ...formData, items: [...formData.items, newItem] });
    }

    setShowProductDropdown(false);
    setProductSearch('');
  };

  const handleItemChange = (index, field, value) => {
    const updatedItems = [...formData.items];

    // Reject negative values for quantity and price
    if (field === 'quantity') {
      const numVal = parseInt(value) || 0;
      if (numVal < 0) {
        toast.error('Quantity cannot be negative');
        return;
      }
      updatedItems[index][field] = Math.max(1, numVal);
    } else if (field === 'unitPrice') {
      const numVal = parseFloat(value) || 0;
      if (numVal < 0) {
        toast.error('Price cannot be negative');
        return;
      }
      updatedItems[index][field] = Math.max(0, numVal);
    } else {
      updatedItems[index][field] = value;
    }

    if (field === 'quantity' || field === 'unitPrice') {
      updatedItems[index].total = updatedItems[index].quantity * updatedItems[index].unitPrice;
    }

    setFormData({ ...formData, items: updatedItems });
  };

  const handleRemoveItem = (index) => {
    const updatedItems = formData.items.filter((_, i) => i !== index);
    setFormData({ ...formData, items: updatedItems });
  };

  const handleSubmit = async (e, status = 'draft') => {
    e.preventDefault();
    setErrors({});

    if (!formData.customer && !formData.customerName) {
      toast.error('Please select a customer');
      return;
    }

    if (formData.items.length === 0) {
      toast.error('Please add at least one item');
      return;
    }

    // Validate due date is not before invoice date
    if (formData.dueDate && formData.invoiceDate && formData.dueDate < formData.invoiceDate) {
      setErrors({ dueDate: 'Due date cannot be before invoice date' });
      toast.error('Due date cannot be before invoice date');
      return;
    }

    try {
      setSaving(true);
      // The server recalculates every amount; it needs the customer, the lines (price = rate) and the tax type.
      const invoiceData = {
        ...(formData.customer ? { customerId: formData.customer } : { customer: { name: formData.customerName } }),
        invoiceDate: formData.invoiceDate,
        dueDate: formData.dueDate || null,
        taxType: formData.taxType,
        items: formData.items.map((item) => ({
          product: item.product || null,
          productName: item.productName,
          hsnCode: item.hsn,
          quantity: Number(item.quantity),
          rate: Number(item.unitPrice),
          taxRate: Number(item.taxRate),
        })),
        notes: formData.notes,
        termsAndConditions: formData.terms,
        status,
      };

      if (isEdit) {
        await invoicesAPI.update(id, invoiceData);
        toast.success('Invoice updated successfully');
      } else {
        await invoicesAPI.create(invoiceData);
        toast.success('Invoice created successfully');
      }

      navigate('invoices');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to save invoice');
    } finally {
      setSaving(false);
    }
  };

  const filteredCustomers = customers.filter((c) =>
    c.name.toLowerCase().includes(customerSearch.toLowerCase()) ||
    c.email?.toLowerCase().includes(customerSearch.toLowerCase())
  );

  // Filter out raw materials from product search - only show finished goods and other sellable products
  const filteredProducts = products.filter((p) => {
    const matchesSearch = p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
      p.sku?.toLowerCase().includes(productSearch.toLowerCase());
    const isNotRawMaterial = p.category?.type !== 'raw_material' && p.type !== 'raw_material';
    return matchesSearch && isNotRawMaterial;
  });

  // Handle Escape key to close dropdowns
  const handleCustomerKeyDown = (e) => {
    if (e.key === 'Escape') {
      setShowCustomerDropdown(false);
      e.target.blur();
    }
  };

  const handleProductKeyDown = (e) => {
    if (e.key === 'Escape') {
      setShowProductDropdown(false);
      e.target.blur();
    }
  };

  if (loading) {
    return <LoadingSpinner.Page />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <PageHeader
        title={isEdit ? 'Edit Invoice' : 'Create Invoice'}
        subtitle={isEdit ? 'Update invoice details' : 'Generate a new sales invoice'}
        backButton
        backTo={orgUrl('invoices')}
      />

      <form onSubmit={(e) => handleSubmit(e, 'draft')}>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Content */}
          <div className="lg:col-span-2 space-y-6">
            {/* Customer Selection */}
            <Card>
              <Card.Header>
                <Card.Title>Customer Details</Card.Title>
              </Card.Header>
              <Card.Content>
                <div className="relative">
                  <label htmlFor="customer-search" className="block text-sm font-medium text-secondary mb-1.5">
                    Select Customer
                  </label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} aria-hidden="true" />
                    <input
                      id="customer-search"
                      type="text"
                      value={formData.customerName || customerSearch}
                      onChange={(e) => {
                        setCustomerSearch(e.target.value);
                        setFormData({ ...formData, customer: '', customerName: '' });
                        setShowCustomerDropdown(true);
                      }}
                      onFocus={() => setShowCustomerDropdown(true)}
                      // close when clicking elsewhere (delay lets a click on a list item register first)
                      onBlur={() => setTimeout(() => setShowCustomerDropdown(false), 200)}
                      onKeyDown={handleCustomerKeyDown}
                      placeholder="Search customers..."
                      className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors"
                      autoComplete="off"
                      aria-expanded={showCustomerDropdown && filteredCustomers.length > 0}
                      aria-haspopup="listbox"
                    />
                  </div>

                  {showCustomerDropdown && filteredCustomers.length > 0 && (
                    <ul
                      className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-60 overflow-y-auto"
                      onMouseDown={(e) => e.preventDefault()}
                      role="listbox"
                    >
                      {filteredCustomers.map((customer) => (
                        <li key={customer._id} role="option">
                          <button
                            type="button"
                            onClick={() => handleCustomerSelect(customer)}
                            className="w-full text-left px-4 py-3 hover:bg-gray-50 border-b border-gray-100 last:border-0 focus:bg-gray-50 focus:outline-none"
                          >
                            <p className="font-medium text-secondary">{customer.name}</p>
                            <p className="text-sm text-gray-500">{customer.email} • {customer.phone}</p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Card.Content>
            </Card>

            {/* Invoice Items */}
            <Card>
              <Card.Header>
                <Card.Title>Invoice Items</Card.Title>
                <div className="flex gap-2">
                  <div className="relative">
                    <input
                      type="text"
                      value={productSearch}
                      onChange={(e) => {
                        setProductSearch(e.target.value);
                        setShowProductDropdown(true);
                      }}
                      onFocus={() => setShowProductDropdown(true)}
                      // close when clicking elsewhere (delay lets a click on a list item register first)
                      onBlur={() => setTimeout(() => setShowProductDropdown(false), 200)}
                      onKeyDown={handleProductKeyDown}
                      placeholder="Search products..."
                      className="w-48 sm:w-64 px-3 py-2 border border-gray-300 rounded-lg focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors text-sm"
                      aria-label="Search products to add"
                    />

                    {showProductDropdown && productSearch && filteredProducts.length > 0 && (
                      <ul className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-60 overflow-y-auto" role="listbox" onMouseDown={(e) => e.preventDefault()}>
                        {filteredProducts.map((product) => (
                          <li key={product._id} role="option">
                            <button
                              type="button"
                              onClick={() => handleProductAdd(product)}
                              className="w-full text-left px-4 py-3 hover:bg-gray-50 border-b border-gray-100 last:border-0 focus:bg-gray-50 focus:outline-none"
                            >
                              <p className="font-medium text-secondary">{product.name}</p>
                              <p className="text-sm text-gray-500">
                                SKU: {product.sku} • {money(product.unitPrice ?? product.sellingPrice ?? 0)}
                              </p>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={QrCode}
                    as={Link}
                    to={orgUrl('scanner')}
                  >
                    Scan QR
                  </Button>
                </div>
              </Card.Header>
              <Card.Content className="p-0">
                {formData.items.length === 0 ? (
                  <EmptyState
                    icon={Calculator}
                    title="No items added yet"
                    description="Search for products or scan QR code to add items"
                    compact
                  />
                ) : (
                  <>
                    {/* Mobile Card Layout */}
                    <div className="md:hidden divide-y divide-gray-100">
                      {formData.items.map((item, index) => (
                        <div key={index} className="p-4 space-y-3">
                          <div className="flex justify-between items-start gap-2">
                            <input
                              type="text"
                              value={item.productName}
                              onChange={(e) => handleItemChange(index, 'productName', e.target.value)}
                              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:border-primary focus:ring-1 focus:ring-primary/20 font-medium"
                              aria-label={`Product name for item ${index + 1}`}
                              placeholder="Product name"
                            />
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(index)}
                              className="p-2.5 text-red-500 hover:bg-red-50 rounded-lg transition-colors flex-shrink-0"
                              aria-label={`Remove item ${index + 1}`}
                            >
                              <Trash2 size={18} />
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs text-gray-500 mb-1">{itemCodeLabel()}</label>
                              <input
                                type="text"
                                value={item.hsn}
                                onChange={(e) => handleItemChange(index, 'hsn', e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:border-primary focus:ring-1 focus:ring-primary/20"
                                aria-label={`${itemCodeLabel()} code for item ${index + 1}`}
                              />
                            </div>
                            <div>
                              <label className="block text-xs text-gray-500 mb-1">Qty</label>
                              <input
                                type="number"
                                min="1"
                                value={item.quantity}
                                onChange={(e) => handleItemChange(index, 'quantity', parseInt(e.target.value) || 1)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-center focus:border-primary focus:ring-1 focus:ring-primary/20"
                                aria-label={`Quantity for item ${index + 1}`}
                              />
                            </div>
                            <div>
                              <label className="block text-xs text-gray-500 mb-1">Unit Price</label>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={item.unitPrice}
                                onChange={(e) => handleItemChange(index, 'unitPrice', parseFloat(e.target.value) || 0)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-right focus:border-primary focus:ring-1 focus:ring-primary/20"
                                aria-label={`Unit price for item ${index + 1}`}
                              />
                            </div>
                            <div>
                              <label className="block text-xs text-gray-500 mb-1">Tax %</label>
                              <select
                                value={item.taxRate}
                                onChange={(e) => handleItemChange(index, 'taxRate', parseFloat(e.target.value))}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:border-primary focus:ring-1 focus:ring-primary/20"
                                aria-label={`Tax rate for item ${index + 1}`}
                              >
                                {taxRateOptions(item.taxRate).map((rate) => (
                                  <option key={rate.value} value={rate.value}>{rate.label}</option>
                                ))}
                              </select>
                            </div>
                          </div>
                          <div className="flex justify-end pt-2 border-t border-gray-100">
                            <span className="text-sm text-gray-500 mr-2">Total:</span>
                            <span className="font-semibold text-primary">
                              {curAmt()}{(item.total || 0).toLocaleString(loc(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop Table Layout */}
                    <div className="hidden md:block">
                      <Table>
                        <Table.Head>
                          <Table.Row>
                            <Table.Header>Product</Table.Header>
                            <Table.Header>{itemCodeLabel()}</Table.Header>
                            <Table.Header align="center">Qty</Table.Header>
                            <Table.Header align="right">Unit Price</Table.Header>
                            <Table.Header align="center">Tax %</Table.Header>
                            <Table.Header align="right">Total</Table.Header>
                            <Table.Header className="w-12"></Table.Header>
                          </Table.Row>
                        </Table.Head>
                        <Table.Body>
                          {formData.items.map((item, index) => (
                            <Table.Row key={index}>
                              <Table.Cell>
                                <input
                                  type="text"
                                  value={item.productName}
                                  onChange={(e) => handleItemChange(index, 'productName', e.target.value)}
                                  className="w-full px-2 py-1.5 border border-gray-300 rounded focus:border-primary focus:ring-1 focus:ring-primary/20"
                                  aria-label={`Product name for item ${index + 1}`}
                                />
                              </Table.Cell>
                              <Table.Cell>
                                <input
                                  type="text"
                                  value={item.hsn}
                                  onChange={(e) => handleItemChange(index, 'hsn', e.target.value)}
                                  className="w-24 px-2 py-1.5 border border-gray-300 rounded focus:border-primary focus:ring-1 focus:ring-primary/20"
                                  aria-label={`${itemCodeLabel()} code for item ${index + 1}`}
                                />
                              </Table.Cell>
                              <Table.Cell align="center">
                                <input
                                  type="number"
                                  min="1"
                                  value={item.quantity}
                                  onChange={(e) => handleItemChange(index, 'quantity', parseInt(e.target.value) || 1)}
                                  className="w-20 px-2 py-1.5 border border-gray-300 rounded text-center focus:border-primary focus:ring-1 focus:ring-primary/20"
                                  aria-label={`Quantity for item ${index + 1}`}
                                />
                              </Table.Cell>
                              <Table.Cell align="right">
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={item.unitPrice}
                                  onChange={(e) => handleItemChange(index, 'unitPrice', parseFloat(e.target.value) || 0)}
                                  className="w-28 px-2 py-1.5 border border-gray-300 rounded text-right focus:border-primary focus:ring-1 focus:ring-primary/20"
                                  aria-label={`Unit price for item ${index + 1}`}
                                />
                              </Table.Cell>
                              <Table.Cell align="center">
                                <select
                                  value={item.taxRate}
                                  onChange={(e) => handleItemChange(index, 'taxRate', parseFloat(e.target.value))}
                                  className="w-20 px-2 py-1.5 border border-gray-300 rounded focus:border-primary focus:ring-1 focus:ring-primary/20"
                                  aria-label={`Tax rate for item ${index + 1}`}
                                >
                                  {taxRateOptions(item.taxRate).map((rate) => (
                                    <option key={rate.value} value={rate.value}>{rate.label}</option>
                                  ))}
                                </select>
                              </Table.Cell>
                              <Table.Cell align="right" className="font-semibold">
                                {curAmt()}{(item.total || 0).toLocaleString(loc(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </Table.Cell>
                              <Table.Cell>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveItem(index)}
                                  className="p-1.5 text-red-500 hover:bg-red-50 rounded transition-colors"
                                  aria-label={`Remove item ${index + 1}`}
                                >
                                  <Trash2 size={16} />
                                </button>
                              </Table.Cell>
                            </Table.Row>
                          ))}
                        </Table.Body>
                      </Table>
                    </div>
                  </>
                )}
              </Card.Content>
            </Card>

            {/* Notes & Terms */}
            <Card>
              <Card.Header>
                <Card.Title>Additional Information</Card.Title>
              </Card.Header>
              <Card.Content>
                <div className="grid grid-cols-1 md:grid-cols-1 gap-4">
                  <Textarea
                    label="Notes"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    rows={3}
                    placeholder="Additional notes for the customer..."
                  />
                  <Textarea
                    label="Terms & Conditions"
                    value={formData.terms}
                    onChange={(e) => setFormData({ ...formData, terms: e.target.value })}
                    rows={3}
                  />
                </div>
              </Card.Content>
            </Card>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* Invoice Details */}
            <Card>
              <Card.Header>
                <Card.Title>Invoice Details</Card.Title>
              </Card.Header>
              <Card.Content className="space-y-4">
                <Input
                  label="Invoice Date"
                  type="date"
                  value={formData.invoiceDate}
                  onChange={(e) => setFormData({ ...formData, invoiceDate: e.target.value })}
                  required
                />
                <Input
                  label="Due Date"
                  type="date"
                  value={formData.dueDate}
                  onChange={(e) => {
                    setFormData({ ...formData, dueDate: e.target.value });
                    if (errors.dueDate) setErrors({ ...errors, dueDate: '' });
                  }}
                  min={formData.invoiceDate}
                  error={errors.dueDate}
                />
                {splitTax() && (
                  <Select
                    label="Tax Type"
                    value={formData.taxType}
                    onChange={(e) => setFormData({ ...formData, taxType: e.target.value })}
                    options={[
                      { value: 'gst', label: 'CGST + SGST (Within State)' },
                      { value: 'igst', label: 'IGST (Inter State)' },
                    ]}
                  />
                )}
              </Card.Content>
            </Card>

            {/* Totals */}
            <Card>
              <Card.Header>
                <Card.Title>Summary</Card.Title>
              </Card.Header>
              <Card.Content>
                <dl className="space-y-3">
                  <div className="flex justify-between">
                    <dt className="text-gray-600">Subtotal (excl. tax)</dt>
                    <dd className="font-medium">{curAmt()}{totals.subtotal.toLocaleString(loc(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd>
                  </div>
                  {formData.taxType === 'gst' ? (
                    <>
                      <div className="flex justify-between">
                        <dt className="text-gray-600">CGST</dt>
                        <dd className="font-medium">{curAmt()}{totals.cgst.toLocaleString(loc(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-gray-600">SGST</dt>
                        <dd className="font-medium">{curAmt()}{totals.sgst.toLocaleString(loc(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between">
                      <dt className="text-gray-600">{splitTax() ? 'IGST' : taxName()}</dt>
                      <dd className="font-medium">{curAmt()}{totals.igst.toLocaleString(loc(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd>
                    </div>
                  )}
                  <div className="border-t border-gray-100 pt-3 flex justify-between">
                    <dt className="font-semibold text-secondary">Total (incl. tax)</dt>
                    <dd className="font-bold text-xl text-primary">
                      {curAmt()}{totals.grandTotal.toLocaleString(loc(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </dd>
                  </div>
                </dl>
              </Card.Content>
            </Card>

            {/* Actions */}
            <Card padding="md">
              <div className="space-y-3">
                <Button
                  type="submit"
                  variant="secondary"
                  loading={saving}
                  icon={Save}
                  className="w-full"
                >
                  Save as Draft
                </Button>
                <Button
                  type="button"
                  onClick={(e) => handleSubmit(e, 'sent')}
                  loading={saving}
                  icon={Send}
                  className="w-full"
                >
                  Save & Send
                </Button>
              </div>
            </Card>
          </div>
        </div>
      </form>
    </div>
  );
};

export default InvoiceForm;
