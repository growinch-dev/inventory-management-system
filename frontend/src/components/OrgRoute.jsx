import { Navigate, useParams } from 'react-router-dom';
import useAuthStore from '../store/authStore';
import { Card, Button } from './ui';
import { ShieldX } from 'lucide-react';

/**
 * Protected route that validates the URL slug matches the user's organization.
 * Shows 403 Forbidden if the user doesn't have access to the organization.
 */
const OrgRoute = ({ children }) => {
  const { slug } = useParams();
  const { isAuthenticated, user, tenant } = useAuthStore();

  // Not authenticated - redirect to login
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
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
