// Modules the GrowInch super admin switches on / off per company
// (Platform → Organizations). Keep in sync with backend/src/config/modules.js.
// The super admin always sees everything.
export const MODULES = [
  { key: 'products', label: 'Products', group: 'Inventory', defaultOn: true, paths: ['/products'] },
  { key: 'rawMaterials', label: 'Raw Materials', group: 'Inventory', defaultOn: true, paths: ['/raw-materials'] },
  { key: 'categories', label: 'Categories', group: 'Inventory', defaultOn: true, paths: ['/categories'] },
  { key: 'customers', label: 'Customers', group: 'Inventory', defaultOn: true, paths: ['/customers'] },
  { key: 'vendors', label: 'Vendors', group: 'Inventory', defaultOn: true, paths: ['/vendors'] },
  { key: 'warehouses', label: 'Warehouses & Transfers', group: 'Inventory', defaultOn: false, paths: ['/warehouses', '/transfers'] },
  { key: 'purchases', label: 'Purchases', group: 'Operations', defaultOn: true, paths: ['/purchase-orders'] },
  { key: 'production', label: 'Production', group: 'Operations', defaultOn: true, paths: ['/production'] },
  { key: 'sales', label: 'Sales (Invoices)', group: 'Operations', defaultOn: true, paths: ['/invoices'] },
  { key: 'deliveryChallans', label: 'Delivery Challans', group: 'Operations', defaultOn: true, paths: ['/delivery-challans'] },
  { key: 'pos', label: 'POS / Quick Sale', group: 'Operations', defaultOn: true, paths: ['/pos'] },
  { key: 'movements', label: 'Stock Movements', group: 'Stock', defaultOn: true, paths: ['/movements'] },
  { key: 'labels', label: 'Labels & QR', group: 'Stock', defaultOn: false, paths: ['/labels'] },
  { key: 'expenses', label: 'Expenses', group: 'Finance', defaultOn: true, paths: ['/expenses'] },
  { key: 'payments', label: 'Payments', group: 'Finance', defaultOn: true, paths: ['/payments'] },
  { key: 'receipts', label: 'Receipts', group: 'Finance', defaultOn: true, paths: ['/receipts'] },
  { key: 'investments', label: 'Investments', group: 'Finance', defaultOn: true, paths: ['/investments'] },
  { key: 'salaries', label: 'Salary Payments', group: 'Finance', defaultOn: true, paths: ['/salaries'] },
  { key: 'reports', label: 'Reports', group: 'Finance', defaultOn: true, paths: ['/reports'] },
];

/** Is this module on for the company? (unset = its default) */
export const isModuleOn = (tenant, name) => {
  const v = tenant?.modules?.[name];
  if (typeof v === 'boolean') return v;
  const m = MODULES.find((x) => x.key === name);
  return m ? m.defaultOn : true;
};

export const hasModule = (user, tenant, name) =>
  user?.role === 'super_admin' || isModuleOn(tenant, name);

/** Module that owns a page path ('/invoices/new' or '/:slug/invoices/new' → sales), or null. */
export const moduleForPath = (pathname) => {
  const p = (pathname || '').split('?')[0];
  // Handle slug-prefixed paths: /:slug/products -> /products
  // The slug is the first segment after the leading slash
  const segments = p.split('/').filter(Boolean);
  // Check if path matches directly
  let m = MODULES.find((x) => x.paths.some((base) => p === base || p.startsWith(base + '/')));
  if (m) return m.key;
  // If not found, try without the first segment (org slug)
  if (segments.length >= 2) {
    const pathWithoutSlug = '/' + segments.slice(1).join('/');
    m = MODULES.find((x) => x.paths.some((base) => pathWithoutSlug === base || pathWithoutSlug.startsWith(base + '/')));
    return m ? m.key : null;
  }
  return null;
};

/** Can this user open this page path? (false when its module is switched off) */
export const canOpenPath = (user, tenant, pathname) => {
  const key = moduleForPath(pathname);
  return !key || hasModule(user, tenant, key);
};

// ---- GrowInch super admin: which company's data is being viewed ----------
const VIEW_KEY = 'growinch-view-tenant';
export const getViewTenant = () => {
  try { return localStorage.getItem(VIEW_KEY) || ''; } catch { return ''; }
};
export const setViewTenant = (id) => {
  try {
    if (id) localStorage.setItem(VIEW_KEY, id);
    else localStorage.removeItem(VIEW_KEY);
  } catch { /* storage blocked */ }
};
