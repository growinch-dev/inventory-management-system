import axios from 'axios';
import { getViewTenant } from '../utils/modules';

// Relative '/api' by default so the app works on localhost, a LAN IP, or any
// domain with no rebuild. In dev, Vite proxies '/api' to the backend; in
// production the Express server serves this build and the API from one origin.
// Override with VITE_API_URL only when the API lives on a different host.
const API_URL = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to add auth token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    // GrowInch super admin viewing a company's data (ignored by the server for other users)
    const viewTenant = getViewTenant();
    if (viewTenant) config.headers['X-Tenant-Id'] = viewTenant;
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor for error handling
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const code = error.response?.data?.code;

    // The organization has no active GrowInch licence → its Licence page (activate / ask the admin)
    // Super admin doesn't need a license - skip redirect for them
    if (status === 403 && code === 'LICENSE_REQUIRED') {
      const authData = JSON.parse(localStorage.getItem('auth-storage') || '{}');
      const isSuperAdmin = authData?.state?.user?.role === 'super_admin';
      if (!isSuperAdmin && !['/license', '/login'].includes(window.location.pathname)) {
        window.location.href = '/license';
      }
      return Promise.reject(error);
    }

    // User has no organization assigned - show error but don't logout
    // This is a configuration issue, not an auth failure
    if (status === 403 && code === 'NO_ORGANIZATION') {
      // Let the error propagate to be shown as a toast
      return Promise.reject(error);
    }

    // Only logout on true authentication failures (401), not on other errors
    if (status === 401) {
      // Don't redirect if already on login page or if it's a login request
      const isLoginPage = window.location.pathname === '/login';
      const isLoginRequest = error.config?.url?.includes('/auth/login');
      const isLogoutRequest = error.config?.url?.includes('/auth/logout');

      // Don't logout if the error has a specific code that's not an auth failure
      const isOrgDisabled = code === 'ORG_DISABLED';

      if (!isLoginPage && !isLoginRequest && !isLogoutRequest) {
        // Clear all auth-related storage
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('auth-storage'); // Clear zustand persisted state

        // For org disabled, redirect with a message
        if (isOrgDisabled) {
          window.location.href = '/login?error=org_disabled';
        } else {
          window.location.href = '/login';
        }
      }
    }
    return Promise.reject(error);
  }
);

// Auth API
export const authAPI = {
  login: (data) => api.post('/auth/login', data),
  register: (data) => api.post('/auth/register', data),
  getMe: () => api.get('/auth/me'),
  updateDetails: (data) => api.put('/auth/updatedetails', data),
  // Settings -> Profile: own name, email, phone
  updateProfile: (data) => api.put('/auth/updatedetails', data),
  updatePassword: (data) => api.put('/auth/updatepassword', data),
  // records the sign-out in the usage log (token passed explicitly: it is cleared right after)
  logout: (token) => api.post('/auth/logout', {}, { headers: { Authorization: `Bearer ${token}` } }),
};

// Investments API (capital / owner contributions)
export const investmentsAPI = {
  getAll: (params) => api.get('/investments', { params }),
  create: (data) => api.post('/investments', data),
  delete: (id) => api.delete(`/investments/${id}`),
};

// Expenses API
export const expensesAPI = {
  getAll: (params) => api.get('/expenses', { params }),
  create: (data) => api.post('/expenses', data),
  update: (id, data) => api.put(`/expenses/${id}`, data),
  delete: (id) => api.delete(`/expenses/${id}`),
};

// Salary payments API
export const salariesAPI = {
  getAll: (params) => api.get('/salaries', { params }),
  create: (data) => api.post('/salaries', data),
  delete: (id) => api.delete(`/salaries/${id}`),
};

// Roles & module access API
export const rolesAPI = {
  getAll: () => api.get('/roles'),
  create: (data) => api.post('/roles', data),
  update: (id, data) => api.put(`/roles/${id}`, data),
  delete: (id) => api.delete(`/roles/${id}`),
};

// Categories API
export const categoriesAPI = {
  getAll: (params) => api.get('/categories', { params }),
  create: (data) => api.post('/categories', data),
  update: (id, data) => api.put(`/categories/${id}`, data),
  delete: (id) => api.delete(`/categories/${id}`),
};

// Tenant / Organization API
export const tenantAPI = {
  get: () => api.get('/tenant'),
  update: (data) => api.put('/tenant', data),
  // main company + sub-organizations
  getOrganizations: () => api.get('/tenant/organizations'),
  createOrganization: (data) => api.post('/tenant/organizations', data),
  getBySlug: (slug) => api.get(`/tenant/by-slug/${slug}`), // public branding
};

// Platform admin (GrowInch super admin) — customer onboarding
export const adminAPI = {
  getTenants: () => api.get('/admin/tenants'),
  createTenant: (data) => api.post('/admin/tenants', data),
  // Modules per company: { <moduleKey>: bool }
  updateModules: (id, modules) => api.put(`/admin/tenants/${id}/modules`, modules),
  // Organization login on / off (its sub-organizations follow)
  setStatus: (id, isActive) => api.put(`/admin/tenants/${id}/status`, { isActive }),
  // How many sub-organizations the client's admin may create
  setSubOrgLimit: (id, limit) => api.put(`/admin/tenants/${id}/sub-org-limit`, { limit }),
  // How many logins the organization may have (0 = no limit)
  setUserLimit: (id, limit) => api.put(`/admin/tenants/${id}/user-limit`, { limit }),
  // Products the organization may add (0 = no limit, -1 = not allowed)
  setProductLimit: (id, limit) => api.put(`/admin/tenants/${id}/product-limit`, { limit }),
  // Country (tax system, currency) of an organization
  setCountry: (id, countryCode, taxSettings) => api.put(`/admin/tenants/${id}/country`, { countryCode, taxSettings: taxSettings ?? null }),
  // Usage log: sign-ins / sign-outs / failed sign-ins  { tenant, action, q, from, to, page, limit, withSubs }
  getActivity: (params) => api.get('/admin/activity', { params }),
  // GrowInch licence of an organization
  setLicense: (id, key) => api.post(`/admin/tenants/${id}/license`, { key }),
  removeLicense: (id) => api.delete(`/admin/tenants/${id}/license`),
  // Licence period managed by GrowInch: { enabled, startDate, endDate, maxUsers, note }
  setLicenseControl: (id, data) => api.put(`/admin/tenants/${id}/license-control`, data),
  removeLicenseControl: (id) => api.delete(`/admin/tenants/${id}/license-control`),
  createSubOrg: (id, data) => api.post(`/admin/tenants/${id}/sub-orgs`, data),
  // Logins of an organization
  getUsers: (id) => api.get(`/admin/tenants/${id}/users`),
  createUser: (id, data) => api.post(`/admin/tenants/${id}/users`, data),
  updateUser: (userId, data) => api.put(`/admin/users/${userId}`, data),
};

// Production API
export const productionAPI = {
  getAll: (params) => api.get('/production', { params }),
  getOne: (id) => api.get(`/production/${id}`),
  create: (data) => api.post('/production', data),
};

// Products API
export const productsAPI = {
  getAll: (params) => api.get('/products', { params }),
  getOne: (id) => api.get(`/products/${id}`),
  getBySku: (sku) => api.get(`/products/sku/${sku}`),
  create: (data) => api.post('/products', data),
  update: (id, data) => api.put(`/products/${id}`, data),
  delete: (id) => api.delete(`/products/${id}`),
  updateStock: (id, data) => api.post(`/products/${id}/stock`, data),
  getLowStock: () => api.get('/products/low-stock'),
  getMovements: (id, params) => api.get(`/products/${id}/movements`, { params }),
  regenerateQR: (id) => api.post(`/products/${id}/regenerate-qr`),
};

// Invoices API
export const invoicesAPI = {
  getAll: (params) => api.get('/invoices', { params }),
  getOne: (id) => api.get(`/invoices/${id}`),
  create: (data) => api.post('/invoices', data),
  update: (id, data) => api.put(`/invoices/${id}`, data),
  delete: (id) => api.delete(`/invoices/${id}`),
  updateStatus: (id, data) => api.patch(`/invoices/${id}/status`, data),
  confirm: (id) => api.patch(`/invoices/${id}/confirm`),
  dispatch: (id, data) => api.patch(`/invoices/${id}/dispatch`, data),
  // POS / Quick Sale in one step (stock, paid invoice, payment)
  posSale: (data) => api.post('/invoices/pos-sale', data),
  deliver: (id) => api.patch(`/invoices/${id}/deliver`),
  cancel: (id) => api.patch(`/invoices/${id}/cancel`),
  duplicate: (id) => api.post(`/invoices/${id}/duplicate`),
  getStats: () => api.get('/invoices/stats'),
};

// Suppliers API
export const suppliersAPI = {
  getAll: (params) => api.get('/suppliers', { params }),
  getOne: (id) => api.get(`/suppliers/${id}`),
  create: (data) => api.post('/suppliers', data),
  update: (id, data) => api.put(`/suppliers/${id}`, data),
  delete: (id) => api.delete(`/suppliers/${id}`),
};

// Customers API
export const customersAPI = {
  getAll: (params) => api.get('/customers', { params }),
  getOne: (id) => api.get(`/customers/${id}`),
  create: (data) => api.post('/customers', data),
  update: (id, data) => api.put(`/customers/${id}`, data),
  delete: (id) => api.delete(`/customers/${id}`),
};

// Dashboard API
export const dashboardAPI = {
  getStats: () => api.get('/dashboard/stats'),
  getInventoryValue: () => api.get('/dashboard/inventory-value'),
  getQRActivity: (params) => api.get('/dashboard/qr-activity', { params }),
};

// QR API
export const qrAPI = {
  recordScan: (data) => api.post('/qr/scan', data),
  getHistory: (params) => api.get('/qr/history', { params }),
  bulkGenerate: (productIds) => api.post('/qr/bulk-generate', { productIds }),
  getAnalytics: (params) => api.get('/qr/analytics', { params }),
};

// Warehouses API
export const warehousesAPI = {
  getAll: (params) => api.get('/warehouses', { params }),
  getList: () => api.get('/warehouses/list'),
  getOne: (id) => api.get(`/warehouses/${id}`),
  create: (data) => api.post('/warehouses', data),
  update: (id, data) => api.put(`/warehouses/${id}`, data),
  delete: (id) => api.delete(`/warehouses/${id}`),
  getStats: (id) => api.get(`/warehouses/${id}/stats`),
};

// Transfers API
export const transfersAPI = {
  getAll: (params) => api.get('/transfers', { params }),
  getOne: (id) => api.get(`/transfers/${id}`),
  create: (data) => api.post('/transfers', data),
  ship: (id, data) => api.put(`/transfers/${id}/ship`, data),
  receive: (id, data) => api.put(`/transfers/${id}/receive`, data),
  cancel: (id) => api.put(`/transfers/${id}/cancel`),
  getStats: () => api.get('/transfers/stats'),
  /** Products that can leave a warehouse, with the stock there */
  getProducts: (warehouse) => api.get('/transfers/products', { params: { warehouse } }),
};

// Stock Movements API
export const movementsAPI = {
  getAll: (params) => api.get('/movements', { params }),
  getByProduct: (productId, params) => api.get(`/movements/product/${productId}`, { params }),
  getStats: (params) => api.get('/movements/stats', { params }),
  export: (params) => api.get('/movements/export', { params }),
};

// Purchase Orders API
export const purchaseOrdersAPI = {
  getAll: (params) => api.get('/purchase-orders', { params }),
  getOne: (id) => api.get(`/purchase-orders/${id}`),
  create: (data) => api.post('/purchase-orders', data),
  update: (id, data) => api.put(`/purchase-orders/${id}`, data),
  delete: (id) => api.delete(`/purchase-orders/${id}`),
  confirm: (id) => api.patch(`/purchase-orders/${id}/confirm`),
  receive: (id, data) => api.patch(`/purchase-orders/${id}/receive`, data),
  cancel: (id) => api.patch(`/purchase-orders/${id}/cancel`),
  duplicate: (id) => api.post(`/purchase-orders/${id}/duplicate`),
  getStats: (params) => api.get('/purchase-orders/stats', { params }),
};

// Batches API
export const batchesAPI = {
  getAll: (params) => api.get('/batches', { params }),
  getOne: (id) => api.get(`/batches/${id}`),
  getByProduct: (productId, params) => api.get(`/products/${productId}/batches`, { params }),
  create: (data) => api.post('/batches', data),
  update: (id, data) => api.put(`/batches/${id}`, data),
  markExpired: (id, data) => api.patch(`/batches/${id}/expire`, data),
  quarantine: (id, data) => api.patch(`/batches/${id}/quarantine`, data),
  getExpiryAlerts: (params) => api.get('/batches/expiry/alerts', { params }),
  getStats: (params) => api.get('/batches/stats', { params }),
  selectFIFO: (data) => api.post('/batches/select-fifo', data),
};

// Notifications API
export const notificationsAPI = {
  getAll: (params) => api.get('/notifications', { params }),
  getUnreadCount: () => api.get('/notifications/unread-count'),
  getStats: () => api.get('/notifications/stats'),
  markAsRead: (id) => api.patch(`/notifications/${id}/read`),
  markAllAsRead: () => api.patch('/notifications/read-all'),
  delete: (id) => api.delete(`/notifications/${id}`),
  clearRead: () => api.delete('/notifications/clear-read'),
  triggerAlerts: () => api.post('/notifications/trigger-alerts'),
};

// Tenders API
export const tendersAPI = {
  getAll: (params) => api.get('/tenders', { params }),
  getOne: (id) => api.get(`/tenders/${id}`),
  create: (data) => api.post('/tenders', data),
  update: (id, data) => api.put(`/tenders/${id}`, data),
  delete: (id) => api.delete(`/tenders/${id}`),
  updateStatus: (id, data) => api.patch(`/tenders/${id}/status`, data),
  updateEmd: (id, data) => api.patch(`/tenders/${id}/emd`, data),
  updateSecurityDeposit: (id, data) => api.patch(`/tenders/${id}/security-deposit`, data),
  addSupplyOrder: (id, data) => api.post(`/tenders/${id}/supply`, data),
  updateSupplyOrder: (id, supplyId, data) => api.patch(`/tenders/${id}/supply/${supplyId}`, data),
  addPayment: (id, data) => api.post(`/tenders/${id}/payment`, data),
  getStats: () => api.get('/tenders/stats'),
  getEmdReport: (params) => api.get('/tenders/reports/emd', { params }),
  getSecurityDepositReport: (params) => api.get('/tenders/reports/security-deposit', { params }),
  getPendingSupplyReport: () => api.get('/tenders/reports/pending-supply'),
};

// Demo Issues API
export const demoIssuesAPI = {
  getAll: (params) => api.get('/demo-issues', { params }),
  getOne: (id) => api.get(`/demo-issues/${id}`),
  create: (data) => api.post('/demo-issues', data),
  update: (id, data) => api.put(`/demo-issues/${id}`, data),
  delete: (id) => api.delete(`/demo-issues/${id}`),
  issue: (id, data) => api.patch(`/demo-issues/${id}/issue`, data),
  returnItems: (id, data) => api.patch(`/demo-issues/${id}/return`, data),
  extend: (id, data) => api.patch(`/demo-issues/${id}/extend`, data),
  updateFollowUp: (id, data) => api.patch(`/demo-issues/${id}/follow-up`, data),
  getStats: () => api.get('/demo-issues/stats'),
  getOverdue: () => api.get('/demo-issues/overdue'),
};

// Delivery Challans API
export const deliveryChallansAPI = {
  getAll: (params) => api.get('/delivery-challans', { params }),
  getOne: (id) => api.get(`/delivery-challans/${id}`),
  create: (data) => api.post('/delivery-challans', data),
  update: (id, data) => api.put(`/delivery-challans/${id}`, data),
  delete: (id) => api.delete(`/delivery-challans/${id}`),
  dispatch: (id, data) => api.patch(`/delivery-challans/${id}/dispatch`, data),
  deliver: (id, data) => api.patch(`/delivery-challans/${id}/deliver`, data),
  returnItems: (id, data) => api.patch(`/delivery-challans/${id}/return`, data),
  convertToInvoice: (id, data) => api.patch(`/delivery-challans/${id}/convert-to-invoice`, data),
  getStats: () => api.get('/delivery-challans/stats'),
  getOverdue: () => api.get('/delivery-challans/overdue'),
  createFromInvoice: (invoiceId, data) => api.post(`/delivery-challans/from-invoice/${invoiceId}`, data),
  createFromDemoIssue: (demoIssueId, data) => api.post(`/delivery-challans/from-demo-issue/${demoIssueId}`, data),
};

// Payments API
export const paymentsAPI = {
  getAll: (params) => api.get('/payments', { params }),
  getOne: (id) => api.get(`/payments/${id}`),
  create: (data) => api.post('/payments', data),
  update: (id, data) => api.put(`/payments/${id}`, data),
  delete: (id) => api.delete(`/payments/${id}`),
  getByInvoice: (invoiceId) => api.get(`/payments/invoice/${invoiceId}`),
  getByCustomer: (customerId) => api.get(`/payments/customer/${customerId}`),
  getStats: () => api.get('/payments/stats'),
  getOutstanding: (params) => api.get('/payments/outstanding', { params }),
  updateChequeStatus: (id, data) => api.patch(`/payments/${id}/cheque-status`, data),
};

// Reports API
export const reportsAPI = {
  getSales: (params) => api.get('/reports/sales', { params }),
  getPurchases: (params) => api.get('/reports/purchases', { params }),
  getPayments: (params) => api.get('/reports/payments', { params }),
  getTenders: (params) => api.get('/reports/tenders', { params }),
  getInventory: () => api.get('/reports/inventory'),
  getMovements: (params) => api.get('/reports/movements', { params }),
  getExpiry: () => api.get('/reports/expiry'),
  getProfitLoss: (params) => api.get('/reports/profit-loss', { params }),
};

// Subscriptions API
export const subscriptionsAPI = {
  getPlans: () => api.get('/subscriptions/plans'),
  getCurrentSubscription: () => api.get('/subscriptions/current'),
  subscribe: (data) => api.post('/subscriptions/subscribe', data),
  changePlan: (data) => api.post('/subscriptions/change-plan', data),
  cancelSubscription: () => api.post('/subscriptions/cancel'),
  getUsage: () => api.get('/subscriptions/usage'),
  getPaymentHistory: () => api.get('/subscriptions/invoices'),
  applyCoupon: (code) => api.post('/subscriptions/apply-coupon', { code }),
};

export default api;
