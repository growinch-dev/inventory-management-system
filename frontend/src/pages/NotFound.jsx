import { Link } from 'react-router-dom';
import { Home, ArrowLeft } from 'lucide-react';
import { Button } from '../components/ui';
import { useOrgSlug } from '../hooks/useOrgSlug';

/** inApp: shown inside the app layout (menu and header stay), with a way back to the organization. */
const NotFound = ({ inApp = false }) => {
  const { slug } = useOrgSlug();
  return (
    <div className={`${inApp ? 'min-h-[60vh]' : 'min-h-screen bg-gradient-to-br from-secondary-50 via-white to-primary-50/30'} flex items-center justify-center p-4`}>
      <div className="text-center max-w-md">
        {/* 404 Text */}
        <div className="mb-8">
          <h1 className="text-8xl font-bold text-primary/20 mb-2">404</h1>
          <h2 className="text-2xl font-semibold text-secondary mb-2">Page Not Found</h2>
          <p className="text-secondary-500">
            The page you're looking for doesn't exist or has been moved.
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Button
            as={Link}
            to={inApp && slug ? `/${slug}` : '/'}
            className="inline-flex items-center gap-2"
          >
            <Home size={18} />
            Go to Dashboard
          </Button>
          <Button
            variant="secondary"
            onClick={() => window.history.back()}
            className="inline-flex items-center gap-2"
          >
            <ArrowLeft size={18} />
            Go Back
          </Button>
        </div>
      </div>
    </div>
  );
};

export default NotFound;
