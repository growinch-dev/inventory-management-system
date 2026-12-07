/**
 * Modules the GrowInch super admin can switch on / off per company
 * (Platform -> Organizations). Keep in sync with frontend/src/utils/modules.js.
 *
 *  defaultOn  - value when the company has never been changed
 *  api        - API prefixes blocked for company users when the module is off.
 *               Only write requests are blocked (lists used by other screens,
 *               e.g. customers in the invoice form, keep working); `allMethods`
 *               blocks reading too. A prefix shared by several modules is
 *               allowed when ANY of them is on.
 */
const MODULES = [
  { key: 'products', label: 'Products', defaultOn: true },
  { key: 'rawMaterials', label: 'Raw Materials', defaultOn: true },
  { key: 'categories', label: 'Categories', defaultOn: true },
  { key: 'customers', label: 'Customers', defaultOn: true },
  { key: 'vendors', label: 'Vendors', defaultOn: true },
  { key: 'warehouses', label: 'Warehouses & Transfers', defaultOn: false, api: ['/api/warehouses', '/api/transfers'] },
  { key: 'purchases', label: 'Purchases', defaultOn: true, api: ['/api/purchase-orders'] },
  { key: 'production', label: 'Production', defaultOn: true, api: ['/api/production'] },
  { key: 'sales', label: 'Sales (Invoices)', defaultOn: true, api: ['/api/invoices'] },
  { key: 'deliveryChallans', label: 'Delivery Challans', defaultOn: true, api: ['/api/delivery-challans'] },
  { key: 'pos', label: 'POS / Quick Sale', defaultOn: true, api: ['/api/invoices'] },
  { key: 'movements', label: 'Stock Movements', defaultOn: true },
  { key: 'labels', label: 'Labels & QR', defaultOn: false },
  { key: 'expenses', label: 'Expenses', defaultOn: true, api: ['/api/expenses'] },
  { key: 'payments', label: 'Payments', defaultOn: true },
  { key: 'receipts', label: 'Receipts', defaultOn: true },
  { key: 'investments', label: 'Investments', defaultOn: true, api: ['/api/investments'] },
  { key: 'salaries', label: 'Salary Payments', defaultOn: true, api: ['/api/salaries'] },
  { key: 'reports', label: 'Reports', defaultOn: true, api: ['/api/reports'], allMethods: true },
];

const MODULE_KEYS = MODULES.map((m) => m.key);

const isModuleOn = (modules, key) => {
  const v = modules?.[key];
  if (typeof v === 'boolean') return v;
  const m = MODULES.find((x) => x.key === key);
  return m ? m.defaultOn : true;
};

/** Full on/off map for a company (fills in defaults). */
const resolveModules = (modules) =>
  Object.fromEntries(MODULE_KEYS.map((k) => [k, isModuleOn(modules, k)]));

/** Modules that guard this request URL (empty = not guarded). */
const modulesForRequest = (url, method) => {
  const path = (url || '').split('?')[0];
  const read = ['GET', 'HEAD', 'OPTIONS'].includes(method);
  return MODULES.filter(
    (m) => m.api && (!read || m.allMethods) && m.api.some((p) => path === p || path.startsWith(p + '/'))
  );
};

module.exports = { MODULES, MODULE_KEYS, isModuleOn, resolveModules, modulesForRequest };
