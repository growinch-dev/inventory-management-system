import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { lazy, Suspense } from 'react';
import { LoadingSpinner } from './components/ui';

// Layouts
import DashboardLayout from './layouts/DashboardLayout';
import ModuleRoute from './components/ModuleRoute';

// Components
import ProtectedRoute from './components/ProtectedRoute';
import OrgRoute from './components/OrgRoute';

// Context
import { LanguageProvider } from './context/LanguageContext';

// Auth store
import useAuthStore from './store/authStore';

// Lazy-loaded pages for code splitting
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const NotFound = lazy(() => import('./pages/NotFound'));
const LicensePage = lazy(() => import('./pages/LicensePage'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Products = lazy(() => import('./pages/Products'));
const ProductForm = lazy(() => import('./pages/ProductForm'));
const Invoices = lazy(() => import('./pages/Invoices'));
const InvoiceForm = lazy(() => import('./pages/InvoiceForm'));
const InvoiceDetail = lazy(() => import('./pages/InvoiceDetail'));
const Customers = lazy(() => import('./pages/Customers'));
const Suppliers = lazy(() => import('./pages/Suppliers'));
const Warehouses = lazy(() => import('./pages/Warehouses'));
const Transfers = lazy(() => import('./pages/Transfers'));
const Movements = lazy(() => import('./pages/Movements'));
const LabelGenerator = lazy(() => import('./pages/LabelGenerator'));
const Reports = lazy(() => import('./pages/Reports'));
const Settings = lazy(() => import('./pages/Settings'));
const Organizations = lazy(() => import('./pages/Organizations'));
const ActivityLog = lazy(() => import('./pages/ActivityLog'));
const SubOrganizations = lazy(() => import('./pages/SubOrganizations'));
const Investments = lazy(() => import('./pages/Investments'));
const Salaries = lazy(() => import('./pages/Salaries'));
const PurchaseOrders = lazy(() => import('./pages/PurchaseOrders'));
const PurchaseOrderDetail = lazy(() => import('./pages/PurchaseOrderDetail'));
const PurchaseOrderForm = lazy(() => import('./pages/PurchaseOrderForm'));
const PurchaseOrderReceive = lazy(() => import('./pages/PurchaseOrderReceive'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Tenders = lazy(() => import('./pages/Tenders'));
const TenderForm = lazy(() => import('./pages/TenderForm'));
const TenderDetail = lazy(() => import('./pages/TenderDetail'));
const DemoIssues = lazy(() => import('./pages/DemoIssues'));
const DemoIssueForm = lazy(() => import('./pages/DemoIssueForm'));
const DemoIssueDetail = lazy(() => import('./pages/DemoIssueDetail'));
const DeliveryChallans = lazy(() => import('./pages/DeliveryChallans'));
const DeliveryChallanForm = lazy(() => import('./pages/DeliveryChallanForm'));
const DeliveryChallanDetail = lazy(() => import('./pages/DeliveryChallanDetail'));
const POS = lazy(() => import('./pages/POS'));
const Payments = lazy(() => import('./pages/Payments'));
const Pricing = lazy(() => import('./pages/Pricing'));
const Billing = lazy(() => import('./pages/Billing'));
const LimitDemo = lazy(() => import('./pages/LimitDemo'));
const Production = lazy(() => import('./pages/Production'));
const ProductionForm = lazy(() => import('./pages/ProductionForm'));
const RawMaterials = lazy(() => import('./pages/RawMaterials'));
const Expenses = lazy(() => import('./pages/Expenses'));
const Receipts = lazy(() => import('./pages/Receipts'));
const Categories = lazy(() => import('./pages/Categories'));
const Users = lazy(() => import('./pages/Users'));
const Vendors = lazy(() => import('./pages/Vendors'));

// Page loading fallback
const PageLoader = () => (
  <div className="flex items-center justify-center min-h-[50vh]">
    <LoadingSpinner size="lg" />
  </div>
);

// Public Route - redirects to org dashboard if already logged in
const PublicRoute = ({ children }) => {
  const { isAuthenticated, tenant, user, logout } = useAuthStore();
  if (isAuthenticated) {
    // Super admin goes to admin panel, org users go to their org dashboard
    if (user?.role === 'super_admin') {
      return <Navigate to="/admin/organizations" replace />;
    }
    if (tenant?.slug) {
      return <Navigate to={`/${tenant.slug}/`} replace />;
    }
    // Logged in but no tenant - invalid session state, clear it and show login
    logout();
    return children;
  }
  return children;
};

// Root redirect based on user type
const RootRedirect = () => {
  const { isAuthenticated, tenant, user, logout } = useAuthStore();
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  if (user?.role === 'super_admin') {
    return <Navigate to="/admin/organizations" replace />;
  }
  if (tenant?.slug) {
    return <Navigate to={`/${tenant.slug}/`} replace />;
  }
  // Logged in but no tenant - invalid session state, clear it
  logout();
  return <Navigate to="/login" replace />;
};

function App() {
  return (
    <LanguageProvider>
      <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        {/* Toast Notifications */}
        <Toaster
        position="top-right"
        toastOptions={{
          duration: 3000,
          style: {
            background: '#1E293B',
            color: '#fff',
            borderRadius: '8px',
          },
          success: {
            iconTheme: {
              primary: '#059669',
              secondary: '#fff',
            },
          },
          error: {
            iconTheme: {
              primary: '#DC2626',
              secondary: '#fff',
            },
          },
        }}
      />

      <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* Public Routes */}
        <Route
          path="/login"
          element={
            <PublicRoute>
              <Login />
            </PublicRoute>
          }
        />
        <Route
          path="/register"
          element={
            <PublicRoute>
              <Register />
            </PublicRoute>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <PublicRoute>
              <ForgotPassword />
            </PublicRoute>
          }
        />
        <Route
          path="/reset-password/:token"
          element={
            <PublicRoute>
              <ResetPassword />
            </PublicRoute>
          }
        />

        {/* Per-customer branded login: inventory.growinch.com/login/<slug> */}
        <Route
          path="/login/:slug"
          element={
            <PublicRoute>
              <Login />
            </PublicRoute>
          }
        />

        {/* Organization licence (outside the main layout: works while unlicensed) */}
        <Route
          path="/license"
          element={
            <ProtectedRoute>
              <LicensePage />
            </ProtectedRoute>
          }
        />

        {/* Root redirect */}
        <Route path="/" element={<RootRedirect />} />

        {/* Platform admin routes (super admin only - no org prefix) */}
        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRoles={['super_admin']}>
              <DashboardLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="/admin/organizations" replace />} />
          <Route path="organizations" element={<Organizations />} />
          <Route path="activity" element={<ActivityLog />} />
          <Route path="*" element={<NotFound inApp />} />
        </Route>

        {/* Organization-specific routes (with slug prefix) */}
        <Route
          path="/:slug"
          element={
            <OrgRoute>
              <DashboardLayout />
            </OrgRoute>
          }
        >
          {/* Dashboard */}
          <Route index element={<Dashboard />} />

          {/* Products */}
          <Route path="products" element={<Products />} />
          <Route path="products/new" element={<ProductForm />} />
          <Route path="products/:id/edit" element={<ProductForm />} />

          {/* Invoices */}
          <Route path="invoices" element={<Invoices />} />
          <Route path="invoices/new" element={<InvoiceForm />} />
          <Route path="invoices/:id" element={<InvoiceDetail />} />
          <Route path="invoices/:id/edit" element={<InvoiceForm />} />

          {/* Customers */}
          <Route path="customers" element={<Customers />} />

          {/* Suppliers */}
          <Route path="suppliers" element={<Suppliers />} />

          {/* Purchase Orders */}
          <Route path="purchase-orders" element={<PurchaseOrders />} />
          <Route path="purchase-orders/new" element={<PurchaseOrderForm />} />
          <Route path="purchase-orders/:id" element={<PurchaseOrderDetail />} />
          <Route path="purchase-orders/:id/edit" element={<PurchaseOrderForm />} />
          <Route path="purchase-orders/:id/receive" element={<PurchaseOrderReceive />} />

          {/* Production */}
          <Route path="production" element={<Production />} />
          <Route path="production/new" element={<ProductionForm />} />
          <Route path="production/:id" element={<ProductionForm />} />

          {/* Raw Materials */}
          <Route path="raw-materials" element={<RawMaterials />} />

          {/* Categories */}
          <Route path="categories" element={<Categories />} />

          {/* Users */}
          <Route path="users" element={<Users />} />
          <Route path="sub-organizations" element={<SubOrganizations />} />

          {/* Vendors */}
          <Route path="vendors" element={<Vendors />} />

          {/* Expenses */}
          <Route path="expenses" element={<Expenses />} />

          {/* Warehouses */}
          <Route path="warehouses" element={<ModuleRoute module="warehouses"><Warehouses /></ModuleRoute>} />

          {/* Transfers */}
          <Route path="transfers" element={<ModuleRoute module="warehouses"><Transfers /></ModuleRoute>} />

          {/* Stock Movements / Audit Trail */}
          <Route path="movements" element={<Movements />} />

          {/* Label Generator (QR/Barcode) */}
          <Route path="labels" element={<ModuleRoute module="labels"><LabelGenerator /></ModuleRoute>} />

          {/* Reports */}
          <Route path="reports" element={<Reports />} />

          {/* Settings */}
          <Route path="settings" element={<Settings />} />

          {/* Notifications */}
          <Route path="notifications" element={<Notifications />} />

          {/* Tenders */}
          <Route path="tenders" element={<Tenders />} />
          <Route path="tenders/new" element={<TenderForm />} />
          <Route path="tenders/:id" element={<TenderDetail />} />
          <Route path="tenders/:id/edit" element={<TenderForm />} />

          {/* Demo Issues */}
          <Route path="demo-issues" element={<DemoIssues />} />
          <Route path="demo-issues/new" element={<DemoIssueForm />} />
          <Route path="demo-issues/:id" element={<DemoIssueDetail />} />
          <Route path="demo-issues/:id/edit" element={<DemoIssueForm />} />

          {/* Delivery Challans */}
          <Route path="delivery-challans" element={<DeliveryChallans />} />
          <Route path="delivery-challans/new" element={<DeliveryChallanForm />} />
          <Route path="delivery-challans/:id" element={<DeliveryChallanDetail />} />
          <Route path="delivery-challans/:id/edit" element={<DeliveryChallanForm />} />

          {/* POS / Quick Billing */}
          <Route path="pos" element={<POS />} />

          {/* Payments */}
          <Route path="payments" element={<Payments />} />

          {/* Receipts */}
          <Route path="receipts" element={<Receipts />} />

          {/* Investments & Salary Payments */}
          <Route path="investments" element={<Investments />} />
          <Route path="salaries" element={<Salaries />} />

          {/* Subscription & Billing */}
          <Route path="pricing" element={<Pricing />} />
          <Route path="billing" element={<Billing />} />
          <Route path="settings/billing" element={<Billing />} />

          {/* Limit Enforcement Demo */}
          <Route path="limit-demo" element={<LimitDemo />} />

          {/* Unknown address inside the organization */}
          <Route path="*" element={<NotFound inApp />} />
        </Route>

        {/* Catch all - 404 page */}
        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
      </Router>
    </LanguageProvider>
  );
}

export default App;
