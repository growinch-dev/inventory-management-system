import { useEffect, useState } from 'react';
import { useOrgSlug } from '../hooks/useOrgSlug';
import { LogOut, ArrowRight } from 'lucide-react';
import LicensePanel, { fetchLicenseStatus } from '../components/LicensePanel';
import useAuthStore from '../store/authStore';
import { Button, LoadingSpinner } from '../components/ui';
import growinchLogo from '../assets/growinch-logo.png';

/**
 * Organization licence page. Users of an organization without an active licence
 * land here after signing in; the admin activates the key, others are told to ask.
 */
const LicensePage = () => {
  const { navigate } = useOrgSlug();
  const { user, logout } = useAuthStore();
  const [status, setStatus] = useState(null);
  const [failed, setFailed] = useState(false);

  // Super admin doesn't need a license - redirect to dashboard immediately
  useEffect(() => {
    if (user?.role === 'super_admin') {
      navigate('', { replace: true });
    }
  }, [user?.role, navigate]);

  useEffect(() => {
    // Skip fetching license status for super_admin
    if (user?.role === 'super_admin') return;
    fetchLicenseStatus().then(setStatus).catch(() => setFailed(true));
  }, [user?.role]);

  const signOut = () => { logout(); navigate('/login'); };

  // Don't render anything for super_admin - they'll be redirected
  if (user?.role === 'super_admin') {
    return <LoadingSpinner.Container className="min-h-screen" />;
  }

  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        <div className="flex items-center justify-center gap-2 mb-6">
          <img src={growinchLogo} alt="" className="w-9 h-9" />
          <span className="font-heading font-bold text-xl text-secondary">GrowInch Inventory</span>
        </div>
        {!status && !failed ? (
          <LoadingSpinner.Container className="h-48" />
        ) : failed ? (
          <p className="text-center text-secondary-600">Could not read the licence. Sign in again.</p>
        ) : (
          <LicensePanel status={status} canActivate={status.canActivate} onActivated={(s) => setStatus({ ...status, ...s })} />
        )}
        <div className="mt-4 flex justify-between">
          <Button variant="ghost" icon={LogOut} onClick={signOut}>Sign out</Button>
          {status?.active && <Button icon={ArrowRight} onClick={() => navigate('')}>Continue</Button>}
        </div>
      </div>
    </div>
  );
};

export default LicensePage;
