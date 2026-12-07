import { Navigate } from 'react-router-dom';
import useAuthStore from '../store/authStore';
import { hasModule } from '../utils/modules';

/** Renders the page only if the company has this module; otherwise back to the dashboard. */
const ModuleRoute = ({ module, children }) => {
  const { user, tenant } = useAuthStore();
  return hasModule(user, tenant, module) ? children : <Navigate to="/" replace />;
};

export default ModuleRoute;
