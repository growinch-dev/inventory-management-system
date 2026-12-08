import { country, cur, defaultTaxRate, itemCodeLabel, regionLabel, taxIdLabel, taxName } from './country';
// Column definitions for each module's Excel import template.
// `key` is what the backend receives (POST /api/import/:module); `header` is
// what the user sees in Excel. `options` become a drop-down list in the sheet.

const UNITS = ['PCS', 'CARTON', 'BOX', 'CRATE', 'SET', 'PAIR', 'KG', 'LTR', 'MTR', 'ROLL', 'BAG'];
const PAY_MODES = ['Cash', 'Bank Transfer', 'UPI', 'Cheque', 'Card'];
const CUSTOMER_TYPES = ['Retailer', 'Distributor', 'Hotel / Restaurant', 'Corporate', 'Government', 'Event', 'Individual'];

const addressCols = [
  { key: 'address', header: 'Address', example: '12, Main Bazaar' },
  { key: 'city', header: 'City', example: 'Kovilpatti' },
  { key: 'state', get header() { return `${regionLabel()}`; }, get example() { return country().code === 'IN' ? 'Tamil Nadu' : ''; } },
  { key: 'pincode', header: 'Pincode', example: '628501', text: true },
];

const customerCols = (exampleName, exampleType) => [
  { key: 'name', header: 'Name', required: true, example: exampleName, help: 'Existing name → that record is updated' },
  { key: 'customerType', header: 'Type', options: CUSTOMER_TYPES, example: exampleType },
  { key: 'phone', header: 'Phone', example: '9876543210', text: true },
  { key: 'email', header: 'Email', example: 'orders@example.com' },
  { key: 'gstNumber', get header() { return `${taxIdLabel()}`; }, get example() { return country().code === 'IN' ? '33ABCDE1234F1Z5' : ''; } },
  { key: 'panNumber', header: 'PAN', example: 'ABCDE1234F' },
  ...addressCols,
  { key: 'creditLimit', get header() { return `Credit Limit (${cur()})`; }, example: 50000, number: true },
  { key: 'outstandingBalance', get header() { return `Opening Balance (${cur()})`; }, example: 0, number: true, help: 'Amount the customer already owes you' },
  { key: 'notes', header: 'Notes', example: '' },
];

export const IMPORT_TEMPLATES = {
  products: {
    title: 'Products',
    columns: [
      { key: 'name', header: 'Product Name', required: true, example: 'Packaged Drinking Water 1 Litre (Case of 12)' },
      { key: 'sku', header: 'SKU', required: true, example: 'FG-1L', help: 'Unique code. Existing SKU → that product is updated' },
      { key: 'category', header: 'Category', required: false, example: 'Packaged Water 1 Litre', help: 'Optional. Created automatically if it does not exist' },
      { key: 'unit', header: 'Unit', options: UNITS, example: 'CARTON' },
      { key: 'unitPrice', get header() { return `Selling Price (${cur()})`; }, required: true, example: 115, number: true },
      { key: 'costPrice', get header() { return `Cost Price (${cur()})`; }, example: 78, number: true },
      { key: 'quantity', header: 'Opening Stock', example: 500, number: true },
      { key: 'reorderLevel', header: 'Reorder Level', example: 100, number: true },
      { key: 'hsnCode', get header() { return `${itemCodeLabel()}`; }, example: '22011010', text: true },
      { key: 'taxRate', get header() { return `${taxName()} %`; }, get example() { return defaultTaxRate(); }, number: true },
      { key: 'brand', header: 'Brand', example: '' },
      { key: 'bottleSize', header: 'Bottle Size (ml)', example: 1000, number: true },
      { key: 'warehouse', header: 'Warehouse', example: '', help: 'Warehouse name or code (optional)' },
      { key: 'description', header: 'Description', example: '' },
    ],
  },
  'raw-materials': {
    title: 'Raw Materials',
    columns: [
      { key: 'name', header: 'Material Name', required: true, example: 'PET Preform 28g (1 Litre)' },
      { key: 'sku', header: 'Code / SKU', required: true, example: 'RM-PF28', help: 'Unique code. Existing code → that material is updated' },
      { key: 'category', header: 'Category', required: false, example: 'PET Preforms', help: 'Optional. Created automatically if it does not exist' },
      { key: 'unit', header: 'Unit', options: UNITS, example: 'PCS' },
      { key: 'costPrice', get header() { return `Cost Price (${cur()})`; }, required: true, example: 2.6, number: true },
      { key: 'quantity', header: 'Current Stock', example: 20000, number: true },
      { key: 'reorderLevel', header: 'Minimum Stock', example: 10000, number: true },
      { key: 'hsnCode', get header() { return `${itemCodeLabel()}`; }, example: '39233090', text: true },
      { key: 'taxRate', get header() { return `${taxName()} %`; }, get example() { return defaultTaxRate(); }, number: true },
      { key: 'warehouse', header: 'Warehouse', example: '', help: 'Warehouse name or code (optional)' },
    ],
  },
  categories: {
    title: 'Categories',
    columns: [
      { key: 'name', header: 'Category Name', required: true, example: 'Packaged Water 500ml' },
      { key: 'type', header: 'Type', options: ['Finished Good', 'Raw Material', 'Work in Progress', 'Other'], example: 'Finished Good' },
      { key: 'code', header: 'Code', example: '', help: 'Optional. Made from the name if empty' },
      { key: 'description', header: 'Description', example: '' },
    ],
  },
  customers: { title: 'Customers', columns: customerCols('Sri Vinayaga Agencies', 'Distributor') },
  vendors: { title: 'Vendors', columns: customerCols('Sri Murugan Preforms', 'Corporate') },
  suppliers: {
    title: 'Suppliers',
    columns: [
      { key: 'name', header: 'Supplier Name', required: true, example: 'Chennai Caps & Closures', help: 'Existing name → that record is updated' },
      { key: 'contactPerson', header: 'Contact Person', example: 'Rajesh' },
      { key: 'phone', header: 'Phone', example: '9876543210', text: true },
      { key: 'email', header: 'Email', example: 'sales@example.com' },
      { key: 'gstNumber', get header() { return `${taxIdLabel()}`; }, example: '' },
      { key: 'panNumber', header: 'PAN', example: '' },
      ...addressCols,
      { key: 'paymentTerms', header: 'Payment Terms', example: 'Net 30' },
      { key: 'bankName', header: 'Bank Name', example: '' },
      { key: 'accountNumber', header: 'Account Number', example: '', text: true },
      { key: 'ifscCode', header: 'IFSC', example: '' },
      { key: 'notes', header: 'Notes', example: '' },
    ],
  },
  warehouses: {
    title: 'Warehouses',
    columns: [
      { key: 'code', header: 'Code', required: true, example: 'TUT', help: 'Max 10 characters. Existing code → updated' },
      { key: 'name', header: 'Warehouse Name', required: true, example: 'Thoothukudi Depot' },
      { key: 'type', header: 'Type', options: ['Main', 'Distribution', 'Regional', 'Returns', 'Quarantine'], example: 'Distribution' },
      { key: 'address', header: 'Address', example: '22, Palayamkottai Road' },
      { key: 'city', header: 'City', required: true, example: 'Thoothukudi' },
      { key: 'state', get header() { return `${regionLabel()}`; }, required: true, get example() { return country().code === 'IN' ? 'Tamil Nadu' : ''; } },
      { key: 'pincode', header: 'Pincode', example: '628003', text: true },
      { key: 'contactName', header: 'Contact Person', example: '' },
      { key: 'contactPhone', header: 'Contact Phone', example: '', text: true },
      { key: 'capacity', header: 'Capacity (items)', example: 10000, number: true },
    ],
  },
  expenses: {
    title: 'Expenses',
    columns: [
      { key: 'date', header: 'Date', required: true, example: '30/11/2026', date: true },
      { key: 'category', header: 'Category', required: true, options: ['Salary & Wages', 'Electricity', 'Rent', 'Maintenance & Repairs', 'Transport & Fuel', 'Packaging Materials', 'Marketing & Advertising', 'Office Expenses', 'Phone & Internet', 'Insurance', 'Taxes', 'Professional Fees', 'Miscellaneous'], example: 'Electricity' },
      { key: 'description', header: 'Description', required: true, example: 'Electricity bill – November' },
      { key: 'amount', get header() { return `Amount (${cur()})`; }, required: true, example: 18500, number: true },
      { key: 'vendor', header: 'Paid To', example: 'TANGEDCO' },
      { key: 'paymentMode', header: 'Payment Mode', options: ['Cash', 'Bank Transfer', 'Online Payment', 'UPI', 'Cheque', 'Card', 'Petty Cash'], example: 'Online Payment' },
      { key: 'billNumber', header: 'Bill Number', example: '', text: true },
      { key: 'notes', header: 'Notes', example: '' },
    ],
  },
  investments: {
    title: 'Investments',
    columns: [
      { key: 'date', header: 'Date', required: true, example: '01/04/2026', date: true },
      { key: 'investorName', header: 'Investor / Source', required: true, example: 'Promoter Capital' },
      { key: 'type', header: 'Type', options: ['Capital', 'Owner Contribution', 'Loan', 'Other'], example: 'Capital' },
      { key: 'amount', get header() { return `Amount (${cur()})`; }, required: true, example: 500000, number: true },
      { key: 'mode', header: 'Payment Mode', options: PAY_MODES, example: 'Bank Transfer' },
      { key: 'reference', header: 'Reference', example: '' },
      { key: 'notes', header: 'Notes', example: '' },
    ],
  },
  salaries: {
    title: 'Salary Payments',
    columns: [
      { key: 'date', header: 'Payment Date', required: true, example: '01/12/2026', date: true },
      { key: 'employeeName', header: 'Employee Name', required: true, example: 'Murugan S' },
      { key: 'designation', header: 'Designation', example: 'Machine Operator' },
      { key: 'month', header: 'Salary Month (YYYY-MM)', required: true, example: '2026-11', text: true },
      { key: 'amount', get header() { return `Amount (${cur()})`; }, required: true, example: 16000, number: true },
      { key: 'mode', header: 'Payment Mode', options: PAY_MODES, example: 'Bank Transfer' },
      { key: 'reference', header: 'Reference', example: '' },
      { key: 'notes', header: 'Notes', example: '' },
    ],
  },
};
