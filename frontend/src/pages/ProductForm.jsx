import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useOrgSlug } from '../hooks/useOrgSlug';
import useAuthStore from '../store/authStore';
import { hasModule } from '../utils/modules';
import { Save, Printer } from 'lucide-react';
import { productsAPI, warehousesAPI, categoriesAPI } from '../services/api';
import toast from 'react-hot-toast';
import { validateProductForm } from '../utils/validation';
import {
  PageHeader,
  Card,
  Button,
  Input,
  Select,
  Textarea,
  LoadingSpinner,
} from '../components/ui';
import { MAX_AMOUNT, UNITS } from '../constants';

import { cur, defaultTaxRate, itemCodeLabel, taxRateOptions } from '../utils/country';
const numberOr = (n, fallback) => (Number.isNaN(n) ? fallback : n);

const ProductForm = () => {
  const { user, tenant } = useAuthStore();
  const showWarehouses = hasModule(user, tenant, 'warehouses'); // switched on per company by GrowInch
  const { id } = useParams();
  const { navigate, orgUrl } = useOrgSlug();
  const isEdit = Boolean(id);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [warehouses, setWarehouses] = useState([]);
  const [validationErrors, setValidationErrors] = useState({});
  const [validationWarnings, setValidationWarnings] = useState({});
  // This organization's own categories (Categories page). A product may have none.
  const [categoryOptions, setCategoryOptions] = useState([]);
  const [formData, setFormData] = useState({
    name: '',
    sku: '',
    description: '',
    category: '',
    productType: 'finished_good',
    brand: '',
    hsnCode: '',
    unitPrice: '',
    costPrice: '',
    quantity: 0,
    reorderLevel: 10,
    unit: 'PCS',
    batchNumber: '',
    barcode: '',
    manufacturingDate: '',
    expiryDate: '',
    taxRate: defaultTaxRate(),
    warehouseRef: '',
    bottleSize: {
      size: '',
      unit: 'ml',
    },
  });

  useEffect(() => {
    fetchWarehouses();
    fetchCategories();
    if (isEdit) {
      fetchProduct();
    }
  }, [id]);

  const fetchWarehouses = async () => {
    try {
      const response = await warehousesAPI.getList();
      setWarehouses(response.data.data || []);
    } catch (error) {
      console.error('Failed to load warehouses');
    }
  };

  const fetchCategories = async () => {
    try {
      const response = await categoriesAPI.getAll();
      const cats = (response.data.data || [])
        .filter((c) => c.isActive !== false)
        .map((c) => ({ value: c.value, label: c.name }));
      setCategoryOptions(cats);
    } catch (error) {
      setCategoryOptions([]);
    }
  };

  const fetchProduct = async () => {
    try {
      setLoading(true);
      const response = await productsAPI.getOne(id);
      const product = response.data.data;
      setFormData({
        ...product,
        unitPrice: product.unitPrice?.toString() || '',
        costPrice: product.costPrice?.toString() || '',
        warehouseRef: product.warehouseRef?._id || product.warehouseRef || '',
        manufacturingDate: product.manufacturingDate?.split('T')[0] || '',
        expiryDate: product.expiryDate?.split('T')[0] || '',
      });
    } catch (error) {
      toast.error('Failed to load product');
      navigate('products');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Validate form
    const validation = validateProductForm(isEdit ? { ...formData, quantity: undefined } : formData);
    setValidationErrors(validation.errors);
    setValidationWarnings(validation.warnings);

    if (!validation.isValid) {
      const [firstField, firstError] = Object.entries(validation.errors)[0];
      toast.error(firstError);
      document.getElementById(`product-${firstField}`)?.focus();
      return;
    }

    // Show warning but allow submission
    if (Object.keys(validation.warnings).length > 0) {
      const firstWarning = Object.values(validation.warnings)[0];
      toast(firstWarning, { icon: '\u26a0\ufe0f', duration: 4000 });
    }

    try {
      setSaving(true);
      const data = {
        ...formData,
        unitPrice: parseFloat(formData.unitPrice),
        costPrice: parseFloat(formData.costPrice) || 0,
        quantity: parseInt(formData.quantity) || 0,
        // 0 is a real value for both; only an empty box gets the default
        reorderLevel: numberOr(parseInt(formData.reorderLevel), 10),
        taxRate: numberOr(parseFloat(formData.taxRate), defaultTaxRate()),
      };

      if (isEdit) {
        // stock is changed by movements only: never send back the quantity read when the form opened
        delete data.quantity;
        await productsAPI.update(id, data);
        toast.success('Product updated successfully');
      } else {
        await productsAPI.create(data);
        toast.success('Product created successfully');
      }
      navigate('products');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  // Clear validation when field changes
  const handleFieldChange = (field, value) => {
    setFormData({ ...formData, [field]: value });
    if (validationErrors[field]) {
      setValidationErrors({ ...validationErrors, [field]: undefined });
    }
    if (validationWarnings[field]) {
      setValidationWarnings({ ...validationWarnings, [field]: undefined });
    }
  };

  const warehouseOptions = [
    { value: '', label: 'Select Warehouse' },
    ...warehouses.map((w) => ({ value: w._id, label: w.name })),
  ];

  if (loading) {
    return <LoadingSpinner.Page />;
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
      {/* Header */}
      <PageHeader
        title={isEdit ? 'Edit Product' : 'Add New Product'}
        subtitle={isEdit ? 'Update product information' : 'Create a new product in your inventory'}
      />

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Basic Information */}
        <Card>
          <Card.Header>
            <Card.Title>Basic Information</Card.Title>
          </Card.Header>
          <Card.Content>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
              <div className="md:col-span-2">
                <Input
                  id="product-name"
                  label="Product Name"
                  value={formData.name}
                  onChange={(e) => handleFieldChange('name', e.target.value)}
                  error={validationErrors.name}
                  placeholder="Enter product name"
                  required
                />
              </div>

              <Input
                label="SKU"
                value={formData.sku}
                onChange={(e) => setFormData({ ...formData, sku: e.target.value.toUpperCase() })}
                placeholder="Auto-generated if empty"
                className="font-mono"
              />

              <Select
                label="Category"
                value={formData.category || ''}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                options={[
                  { value: '', label: 'No category' },
                  ...categoryOptions,
                  // a category that was removed later still shows on old products
                  ...(formData.category && !categoryOptions.some((c) => c.value === formData.category)
                    ? [{ value: formData.category, label: formData.category }]
                    : []),
                ]}
                placeholder={null}
                helperText={categoryOptions.length ? 'Optional' : 'Optional. Add your own categories on the Categories page.'}
              />

              <Input
                label={`${itemCodeLabel()}`}
                value={formData.hsnCode}
                onChange={(e) => setFormData({ ...formData, hsnCode: e.target.value })}
                placeholder="e.g., 9018"
              />

              <Input
                label="Brand"
                value={formData.brand || ''}
                onChange={(e) => setFormData({ ...formData, brand: e.target.value })}
                placeholder="Brand name"
              />

              <Select
                label="Product Type"
                value={formData.productType || 'finished_good'}
                onChange={(e) => setFormData({ ...formData, productType: e.target.value })}
                options={[
                  { value: 'finished_good', label: 'Finished Good' },
                  { value: 'raw_material', label: 'Raw Material' },
                  { value: 'work_in_progress', label: 'Work in Progress' },
                  { value: 'other', label: 'Other' },
                ]}
              />

              <div className="md:col-span-2">
                <Textarea
                  label="Description"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Product description (optional)"
                  rows={3}
                />
              </div>
            </div>
          </Card.Content>
        </Card>

        {/* Bottle Size (for water products) */}
        {formData.category?.includes('mineral_water') && (
          <Card>
            <Card.Header>
              <Card.Title>Bottle Specifications</Card.Title>
              <p className="text-sm text-secondary-500">Size details for water bottles</p>
            </Card.Header>
            <Card.Content>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                <Input
                  label="Bottle Size"
                  type="number"
                  value={formData.bottleSize?.size || ''}
                  onChange={(e) => setFormData({
                    ...formData,
                    bottleSize: { ...formData.bottleSize, size: e.target.value }
                  })}
                  placeholder="e.g., 250, 500, 1000"
                  helperText="Size in ml or liters"
                />

                <Select
                  label="Size Unit"
                  value={formData.bottleSize?.unit || 'ml'}
                  onChange={(e) => setFormData({
                    ...formData,
                    bottleSize: { ...formData.bottleSize, unit: e.target.value }
                  })}
                  options={[
                    { value: 'ml', label: 'Milliliters (ml)' },
                    { value: 'l', label: 'Liters (l)' },
                  ]}
                />
              </div>
            </Card.Content>
          </Card>
        )}

        {/* Pricing & Stock */}
        <Card>
          <Card.Header>
            <Card.Title>Pricing & Stock</Card.Title>
          </Card.Header>
          <Card.Content>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-4">
              <div>
                <Input
                  id="product-unitPrice"
                  error={validationErrors.unitPrice}
                  max={MAX_AMOUNT}
                  label={`Unit Price (${cur()})`}
                  type="number"
                  value={formData.unitPrice}
                  onChange={(e) => handleFieldChange('unitPrice', e.target.value)}
                  placeholder="0.00"
                  min="0"
                  step="0.01"
                  required
                  className={validationWarnings.unitPrice ? 'border-warning' : ''}
                />
                {validationWarnings.unitPrice && (
                  <p className="mt-1 text-sm text-warning">{validationWarnings.unitPrice}</p>
                )}
              </div>

              <Input
                id="product-costPrice"
                error={validationErrors.costPrice}
                max={MAX_AMOUNT}
                label={`Cost Price (${cur()})`}
                type="number"
                value={formData.costPrice}
                onChange={(e) => handleFieldChange('costPrice', e.target.value)}
                placeholder="0.00"
                min="0"
                step="0.01"
              />

              <Select
                label="Tax Rate (%)"
                value={formData.taxRate}
                onChange={(e) => setFormData({ ...formData, taxRate: e.target.value })}
                options={taxRateOptions(formData.taxRate).map((t) => ({ value: t.value.toString(), label: t.label }))}
                placeholder="Select Tax Rate"
              />

              <Input
                id="product-quantity"
                error={isEdit ? undefined : validationErrors.quantity}
                label="Opening Quantity"
                type="number"
                value={formData.quantity}
                onChange={(e) => handleFieldChange('quantity', e.target.value)}
                min="0"
                max={isEdit ? undefined : MAX_AMOUNT}
                helperText={isEdit ? "Stock adjustments should be done via movements" : ""}
                disabled={isEdit}
              />

              <Input
                id="product-reorderLevel"
                error={validationErrors.reorderLevel}
                label="Reorder Level"
                type="number"
                value={formData.reorderLevel}
                onChange={(e) => handleFieldChange('reorderLevel', e.target.value)}
                min="0"
                max={MAX_AMOUNT}
                helperText="Low stock alert threshold"
              />

              <Select
                label="Unit of Measure"
                value={formData.unit}
                onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                options={UNITS}
                placeholder="Select Unit"
              />
            </div>
          </Card.Content>
        </Card>

        {/* Batch & Tracking Information */}
        <Card>
          <Card.Header>
            <Card.Title subtitle="Batch tracking and product identification">Batch & Tracking</Card.Title>
          </Card.Header>
          <Card.Content>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-4">
              <Input
                label="Barcode / UPC (optional)"
                value={formData.barcode || ''}
                onChange={(e) => setFormData({ ...formData, barcode: e.target.value })}
                placeholder="e.g., 8901234567890"
                helperText="Only if the product has a printed barcode. QR codes are made on the Labels page."
              />

              <Input
                label="Batch Number"
                value={formData.batchNumber || ''}
                onChange={(e) => setFormData({ ...formData, batchNumber: e.target.value.toUpperCase() })}
                placeholder="e.g., BATCH-2024-001"
              />

              {showWarehouses && (
              <Select
                label="Warehouse"
                value={formData.warehouseRef}
                onChange={(e) => setFormData({ ...formData, warehouseRef: e.target.value })}
                options={warehouseOptions}
                placeholder={null}
              />
              )}

              <div>
                <Input
                  id="product-manufacturingDate"
                  label="Manufacturing Date"
                  type="date"
                  value={formData.manufacturingDate}
                  onChange={(e) => handleFieldChange('manufacturingDate', e.target.value)}
                  className={validationErrors.manufacturingDate ? 'input-error' : ''}
                />
                {validationErrors.manufacturingDate && (
                  <p className="mt-1 text-sm text-danger">{validationErrors.manufacturingDate}</p>
                )}
              </div>

              <div>
                <Input
                  id="product-expiryDate"
                  label="Expiry Date"
                  type="date"
                  value={formData.expiryDate}
                  onChange={(e) => handleFieldChange('expiryDate', e.target.value)}
                  helperText={!validationErrors.expiryDate ? "Best before date" : undefined}
                  className={validationErrors.expiryDate ? 'input-error' : ''}
                />
                {validationErrors.expiryDate && (
                  <p className="mt-1 text-sm text-danger">{validationErrors.expiryDate}</p>
                )}
              </div>
            </div>
          </Card.Content>
        </Card>

        {/* QR Code Preview (for edit mode) */}
        {isEdit && formData.qrCode && (
          <Card>
            <Card.Header>
              <Card.Title>QR Code</Card.Title>
            </Card.Header>
            <Card.Content>
              <div className="flex items-center gap-6">
                <img
                  src={formData.qrCode}
                  alt={`QR Code for ${formData.name}`}
                  className="w-32 h-32 border rounded-lg"
                />
                <div>
                  <p className="text-sm text-secondary-500 mb-3">
                    Scan this QR code to quickly access product details or update stock.
                  </p>
                  <Button type="button" variant="secondary" size="sm" icon={Printer}>
                    Print QR Label
                  </Button>
                </div>
              </div>
            </Card.Content>
          </Card>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-secondary-100">
          <Button as={Link} to={orgUrl('products')} variant="secondary">
            Cancel
          </Button>
          <Button type="submit" loading={saving} icon={Save}>
            {isEdit ? 'Update Product' : 'Create Product'}
          </Button>
        </div>
      </form>
    </div>
  );
};

export default ProductForm;
