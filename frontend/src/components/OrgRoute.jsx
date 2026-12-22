import { Navigate, useLocation, useParams } from 'react-router-dom';
import useAuthStore from '../store/authStore';
import { Card, Button } from './ui';
import { ShieldX } from 'lucide-react';

// First parts of app pages. The server never gives these to an organization as its slug
// (RESERVED_SLUGS), so an address starting with one is a page link without the organization.
const APP_SECTIONS = new Set([
  'dashboard', 'products', 'invoices', 'customers', 'suppliers', 'vendors', 'purchase-orders', 'production',
  'raw-materials', 'categories', 'users', 'expenses', 'warehouses', 'transfers', 'movements', 'labels', 'reports',
  'settings', 'notifications', 'tenders', 'demo-issues', 'delivery-challans', 'pos', 'payments', 'receipts',
  'pricing', 'billing', 'limit-demo', 'investments', 'salaries', 'sub-organizations',
]);

/**
 * Protected route that validates the URL slug matches the user's organization.
 * Shows 403 Forbidden if the user doesn't have access to the organization.
 */
const OrgRoute = ({ children }) => {
  const { slug } = useParams();
  const location = useLocation();
  const { isAuthenticated, user, tenant } = useAuthStore();

  // Not authenticated - redirect to login
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // "/products/new" -> "/<organization>/products/new"
  if (APP_SECTIONS.has(slug)) {
    if (!tenant?.slug) return <Navigate to="/" replace />;
    const path = slug === 'dashboard' ? '' : location.pathname;
    return <Navigate to={`/${tenant.slug}${path}${location.search}`} replace />;
  }

  // Super admin has access to all organizations
  if (user?.role === 'super_admin') {
    return children;
  }

  // No slug in URL - redirect to org-prefixed URL
  if (!slug && tenant?.slug) {
    return <Navigate to={`/${tenant.slug}/`} replace />;
  }

  // Validate slug matches user's tenant
  if (slug && tenant?.slug && slug !== tenant.slug) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-4">
        <Card padding="lg" className="max-w-md text-center">
          <div className="w-16 h-16 bg-danger/10 rounded-full flex items-center justify-center mx-auto mb-4">
            <ShieldX className="w-8 h-8 text-danger" />
          </div>
          <h1 className="text-2xl font-bold text-secondary mb-2">403 - Access Denied</h1>
          <p className="text-secondary-500 mb-6">
            You don't have permission to access this organization.
          </p>
          <Button as="a" href={`/${tenant.slug}/`} className="w-full">
            Go to your organization
          </Button>
        </Card>
      </div>
    );
  }

  return children;
};

export default OrgRoute;
