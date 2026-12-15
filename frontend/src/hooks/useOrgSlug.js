import { useParams, useNavigate } from 'react-router-dom';
import { useCallback } from 'react';
import useAuthStore from '../store/authStore';

/**
 * Hook to get the current organization slug from URL or tenant.
 * Returns the slug and helper functions for building org-prefixed URLs.
 */
export const useOrgSlug = () => {
  const { slug: urlSlug } = useParams();
  const { tenant, user } = useAuthStore();
  const reactNavigate = useNavigate();

  // Get slug from URL params or fall back to tenant slug
  const slug = urlSlug || tenant?.slug || '';

  // Check if user has access to this slug
  const hasAccess = () => {
    if (!slug) return false;
    if (user?.role === 'super_admin') return true;
    return tenant?.slug === slug;
  };

  // Build a URL with the org slug prefix
  const orgUrl = useCallback((path) => {
    if (!slug) return path.startsWith('/') ? path : `/${path}`;
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    return cleanPath ? `/${slug}/${cleanPath}` : `/${slug}`;
  }, [slug]);

  // Navigate to an org-prefixed URL
  const navigate = useCallback((path, options) => {
    // If path starts with /admin or /login or /license, don't add slug
    if (typeof path === 'string' && (path.startsWith('/admin') || path.startsWith('/login') || path.startsWith('/license') || path.startsWith('/register') || path.startsWith('/forgot'))) {
      reactNavigate(path, options);
      return;
    }
    // For relative paths or org-specific paths, add slug prefix
    if (typeof path === 'string') {
      reactNavigate(orgUrl(path), options);
    } else {
      // For navigate with delta (e.g., navigate(-1))
      reactNavigate(path, options);
    }
  }, [orgUrl, reactNavigate]);

  // Get the base path for navigation (with slug)
  const basePath = slug ? `/${slug}` : '';

  return {
    slug,
    hasAccess,
    orgUrl,
    navigate,
    basePath,
    isSuperAdmin: user?.role === 'super_admin',
  };
};

/**
 * Get org slug from tenant (for use outside components)
 */
export const getOrgSlug = () => {
  const authData = JSON.parse(localStorage.getItem('auth-storage') || '{}');
  return authData?.state?.tenant?.slug || '';
};

export default useOrgSlug;
