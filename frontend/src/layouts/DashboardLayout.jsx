import { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate, Outlet, Navigate, useParams } from 'react-router-dom';
import {
  Shield,
  LayoutDashboard,
  Package,
  FileText,
  Users,
  Truck,
  Warehouse,
  ArrowRightLeft,
  Activity,
  Tags,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  Search,
  ChevronDown,
  ChevronRight,
  ShoppingCart,
  Gavel,
  Stethoscope,
  ClipboardList,
  Zap,
  
  TrendingUp,
  Wallet,
  FolderTree,
  UserCog,
  Building2,
  History,
} from 'lucide-react';
import { canOpenPath } from '../utils/modules';
import CompanySwitcher from '../components/CompanySwitcher';
import useAuthStore from '../store/authStore';
import growinchLogo from '../assets/growinch-logo.png';
import { useLanguage } from '../context/LanguageContext';
import { LanguageSwitcher } from '../components/ui';
import NotificationCenter from '../components/NotificationCenter';

import { loc, setCurrentCountry } from '../utils/country';
import CurrencyIcon from '../components/CurrencyIcon';

// Navigation items - paths are relative (without leading /) for org routes
// Admin routes use full paths starting with /admin/
const getNavigationGroups = (orgUrl) => [
  {
    id: 'main',
    items: [
      { name: 'Dashboard', href: orgUrl(''), icon: LayoutDashboard },
    ],
  },
  {
    id: 'masters',
    label: 'Masters',
    items: [
      { name: 'Products', href: orgUrl('products'), icon: Package },
      { name: 'Raw Materials', href: orgUrl('raw-materials'), icon: Package },
      { name: 'Categories', href: orgUrl('categories'), icon: FolderTree },
      { name: 'Customers', href: orgUrl('customers'), icon: Users },
      { name: 'Vendors', href: orgUrl('vendors'), icon: Building2 },
      { name: 'Warehouses', href: orgUrl('warehouses'), icon: Warehouse, module: 'warehouses' },
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    items: [
      { name: 'Purchase Orders', href: orgUrl('purchase-orders'), icon: ShoppingCart },
      { name: 'Production', href: orgUrl('production'), icon: Activity },
      { name: 'Invoices', href: orgUrl('invoices'), icon: FileText },
      { name: 'Delivery Challans', href: orgUrl('delivery-challans'), icon: ClipboardList },
      { name: 'POS / Quick Sale', href: orgUrl('pos'), icon: Zap },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventory',
    items: [
      { name: 'Stock Movements', href: orgUrl('movements'), icon: History },
      { name: 'Transfers', href: orgUrl('transfers'), icon: ArrowRightLeft, module: 'warehouses' },
      { name: 'Labels & QR', href: orgUrl('labels'), icon: Tags, module: 'labels' },
    ],
  },
  {
    id: 'accounts',
    label: 'Accounts',
    items: [
      { name: 'Expenses', href: orgUrl('expenses'), icon: FileText },
      { name: 'Payments', href: orgUrl('payments'), icon: CurrencyIcon },
      { name: 'Receipts', href: orgUrl('receipts'), icon: CurrencyIcon },
      { name: 'Investments', href: orgUrl('investments'), icon: TrendingUp },
      { name: 'Salary Payments', href: orgUrl('salaries'), icon: Wallet },
    ],
  },
  {
    id: 'reports',
    label: 'Reports & Tools',
    items: [
      { name: 'Reports', href: orgUrl('reports'), icon: BarChart3 },
      { name: 'Users', href: orgUrl('users'), icon: UserCog },
      { name: 'Sub-organizations', href: orgUrl('sub-organizations'), icon: Building2, companyAdminOnly: true },
      { name: 'Settings', href: orgUrl('settings'), icon: Settings },
    ],
  },
  {
    id: 'platform',
    label: 'Platform',
    items: [
      { name: 'Organizations', href: '/admin/organizations', icon: Building2, superAdminOnly: true },
      { name: 'Activity log', href: '/admin/activity', icon: History, superAdminOnly: true },
    ],
  },
];

const DashboardLayout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const userMenuRef = useRef(null);
  const searchInputRef = useRef(null);
  const mobileSearchRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { slug: urlSlug } = useParams();
  const { user, tenant, logout, refreshMe } = useAuthStore();

  // Detect platform for keyboard shortcut hint
  const isMac = typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform);

  // Get the current org slug from URL or tenant
  const slug = urlSlug || tenant?.slug || '';

  // Helper to build org-prefixed URLs
  const orgUrl = (path) => {
    if (!slug) return `/${path}`;
    return path ? `/${slug}/${path}` : `/${slug}`;
  };

  // Generate navigation groups with proper URLs
  const navigationGroups = getNavigationGroups(orgUrl);
  // currency, tax names and number format of this organization's country (utils/country.js)
  setCurrentCountry(tenant?.countryCode, tenant?.taxSettings);
  const { t } = useLanguage();
  const showSwitcher = user?.role === 'super_admin' || user?.role === 'admin' || !!user?.isOwner;
  // licence ending soon -> warn the company admin (GrowInch super admin sees it on Organizations)
  const [licenceSoon, setLicenceSoon] = useState(null);
  useEffect(() => {
    if (user?.role === 'super_admin' || !(user?.role === 'admin' || user?.isOwner)) return;
    import('../services/api').then(({ default: api }) => api.get('/license/status'))
      .then((r) => { const s = r.data.data; setLicenceSoon(s?.required && s.active && s.daysLeft !== null && s.daysLeft <= 15 ? s : null); })
      .catch(() => {});
  }, [user?.role, user?.isOwner, tenant?.id]);
  const [isPhone, setIsPhone] = useState(() => window.matchMedia('(max-width: 639px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const on = (e) => setIsPhone(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // Pick up module / permission changes made by the super admin: re-check on every
  // page change and whenever the window comes back into focus (at most every 5 s).
  const lastRefresh = useRef(0);
  useEffect(() => {
    const refresh = () => {
      if (Date.now() - lastRefresh.current < 5000) return;
      lastRefresh.current = Date.now();
      refreshMe?.();
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [location.pathname, refreshMe]);

  // Desktop app (GrowInch Inventory): its File/View/Help menu bar is shown only for super admins.
  useEffect(() => {
    window.__growinchDesktop?.setUserRole?.(user?.role || null);
  }, [user?.role]);

  // Close user menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setUserMenuOpen(false);
      }
    };

    if (userMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [userMenuOpen]);

  // Close sidebar on route change (mobile)
  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  // Handle keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Escape key - close overlays
      if (e.key === 'Escape') {
        setSidebarOpen(false);
        setUserMenuOpen(false);
        setMobileSearchOpen(false);
        searchInputRef.current?.blur();
        mobileSearchRef.current?.blur();
      }
      // Cmd+K (Mac) or Ctrl+K (Windows/Linux) - focus search
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        if (window.innerWidth < 640) {
          setMobileSearchOpen(true);
          setTimeout(() => mobileSearchRef.current?.focus(), 100);
        } else {
          searchInputRef.current?.focus();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const isActive = (href) => {
    // For org dashboard (e.g., /uae-demo or /uae-demo/)
    if (href === orgUrl('')) {
      return location.pathname === href || location.pathname === `${href}/`;
    }
    // For admin routes
    if (href.startsWith('/admin/')) {
      return location.pathname.startsWith(href);
    }
    // For other org routes
    return location.pathname.startsWith(href);
  };

  // Check if user has permission to view a menu item
  const hasPermission = (href) => {
    // Owner and admins have access to all menus
    if (user?.isOwner || user?.role === 'admin' || user?.role === 'super_admin') {
      return true;
    }

    // Dashboard is always accessible (org root)
    if (href === orgUrl('')) return true;

    // Extract the path part (remove the slug prefix if present)
    let path = href;
    if (slug && href.startsWith(`/${slug}/`)) {
      path = href.slice(slug.length + 1); // Remove /{slug} prefix, keep leading /
    } else if (slug && href === `/${slug}`) {
      path = '/';
    }

    // Map path to permission key
    const permissionMap = {
      '/products': 'products',
      '/raw-materials': 'raw-materials',
      '/categories': 'categories',
      '/customers': 'customers',
      '/vendors': 'vendors',
      '/warehouses': 'warehouses',
      '/purchase-orders': 'purchase-orders',
      '/production': 'production',
      '/invoices': 'invoices',
      '/delivery-challans': 'delivery-challans',
      '/pos': 'pos',
      '/movements': 'movements',
      '/transfers': 'transfers',
      '/labels': 'labels',
      '/expenses': 'expenses',
      '/payments': 'payments',
      '/receipts': 'receipts',
      '/investments': 'investments',
      '/salaries': 'salaries',
      '/reports': 'reports',
      '/users': 'users',
      '/settings': 'settings',
    };

    const permissionKey = permissionMap[path];
    if (!permissionKey) return true; // If no mapping, allow access

    // Check if user has this permission
    return user?.permissions?.includes(permissionKey);
  };

  // Filter navigation groups based on permissions
  const filteredNavigationGroups = navigationGroups.map((group) => ({
    ...group,
    items: group.items.filter((item) =>
      (item.superAdminOnly ? user?.role === 'super_admin' : hasPermission(item.href)) &&
      // sub-organizations: company admin, when GrowInch allows them
      (!item.companyAdminOnly || ((user?.role === 'admin' || user?.isOwner) && (tenant?.subOrgLimit > 0 || !!tenant?.parentTenant))) &&
      // modules are switched on / off per company by the GrowInch super admin
      canOpenPath(user, tenant, item.href)
    ),
  })).filter((group) => group.items.length > 0); // Remove empty groups

  return (
    <div className="min-h-screen bg-surface">
      {/* Mobile sidebar backdrop */}
      <div
        className={`fixed inset-0 bg-black/50 backdrop-blur-sm z-40 lg:hidden transition-opacity duration-300 ${
          sidebarOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      {/* Sidebar */}
      <aside
        className={`fixed top-0 ltr:left-0 rtl:right-0 z-50 h-screen w-64 flex flex-col bg-white ltr:border-r rtl:border-l border-secondary-200 transform transition-transform duration-300 ease-out ${
          sidebarOpen ? 'translate-x-0' : 'ltr:-translate-x-full rtl:translate-x-full'
        } lg:ltr:translate-x-0 lg:rtl:translate-x-0`}
        role="navigation"
        aria-label="Main navigation"
      >
        <div className="flex items-center justify-between h-16 flex-shrink-0 px-5 border-b border-secondary-100">
          <Link to={orgUrl('')} className="flex items-center gap-2.5 group min-w-0">
            {tenant?.settings?.logo ? (
              <>
                <div className="w-9 h-9 rounded-xl overflow-hidden flex items-center justify-center bg-white border border-secondary-100 flex-shrink-0">
                  <img src={tenant.settings.logo} alt={tenant.name || 'Company logo'} className="max-w-full max-h-full object-contain" />
                </div>
                <span className="font-heading font-bold text-secondary truncate">{tenant.name}</span>
              </>
            ) : tenant?.name ? (
              <>
                <div className="w-9 h-9 bg-gradient-to-br from-primary to-primary-700 rounded-xl flex items-center justify-center shadow-sm shadow-primary/20 transition-transform group-hover:scale-105 flex-shrink-0">
                  <Package className="w-5 h-5 text-white" />
                </div>
                <span className="font-heading font-bold text-secondary truncate">{tenant.name}</span>
              </>
            ) : (
              <img src={growinchLogo} alt="GrowInch" className="h-8 object-contain" />
            )}
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-2 text-secondary-500 hover:text-secondary-700 hover:bg-secondary-100 rounded-lg transition-colors"
            aria-label="Close sidebar"
          >
            <X size={20} />
          </button>
        </div>

        {/* phones: the "Viewing" box lives in the slide-out menu (no room in the top bar) */}
        {showSwitcher && isPhone && (
          <div className="px-3 pt-3">
            <CompanySwitcher isSuperAdmin={user?.role === 'super_admin'} />
          </div>
        )}
        <nav className="flex-1 min-h-0 p-2 overflow-y-auto" aria-label="Sidebar navigation">
          {filteredNavigationGroups.map((group) => (
            <div key={group.id} className="mb-1">
              {group.label && (
                <div className="px-3 py-2 text-xs font-semibold text-secondary-400 uppercase tracking-wider">
                  {group.label}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = isActive(item.href);
                  return (
                    <Link
                      key={item.name}
                      to={item.href}
                      className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                        active
                          ? 'bg-primary-50 text-primary'
                          : 'text-secondary-600 hover:bg-secondary-50 hover:text-secondary'
                      }`}
                      aria-current={active ? 'page' : undefined}
                    >
                      <item.icon size={18} className={active ? 'text-primary' : 'text-secondary-400'} />
                      <span>{item.name}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="flex-shrink-0 p-3 border-t border-secondary-100 bg-white">
          <button
            onClick={handleLogout}
            className="flex items-center gap-3 w-full px-4 py-3 rounded-xl text-sm font-medium text-danger hover:bg-danger-light transition-colors"
          >
            <LogOut size={20} />
            <span>{t('nav.logout')}</span>
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="lg:ltr:pl-64 lg:rtl:pr-64 min-h-screen flex flex-col">
        {/* Top header */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-sm border-b border-secondary-200 px-4 lg:px-8 flex items-center justify-between">
          <div className="flex items-center gap-2 sm:gap-4">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 text-secondary-500 hover:text-secondary-700 hover:bg-secondary-100 rounded-lg transition-colors"
              aria-label="Open sidebar"
            >
              <Menu size={24} />
            </button>

            {/* Mobile search button */}
            <button
              onClick={() => {
                setMobileSearchOpen(true);
                setTimeout(() => mobileSearchRef.current?.focus(), 100);
              }}
              className="sm:hidden p-2 text-secondary-500 hover:text-secondary-700 hover:bg-secondary-100 rounded-lg transition-colors"
              aria-label="Search"
            >
              <Search size={20} />
            </button>

            <div className={`hidden sm:flex items-center gap-2 rounded-xl px-3 lg:px-4 py-2.5 w-48 md:w-56 lg:w-72 transition-all duration-200 ${
              searchFocused ? 'bg-white ring-2 ring-primary/20 shadow-sm' : 'bg-secondary-50'
            }`}>
              <Search size={18} className={`flex-shrink-0 transition-colors ${searchFocused ? 'text-primary' : 'text-secondary-400'}`} />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Search..."
                className="bg-transparent border-none outline-none text-sm w-full text-secondary placeholder:text-secondary-400 min-w-0"
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                aria-label="Search"
              />
              <kbd className="hidden lg:inline-flex items-center gap-1 px-2 py-0.5 text-xs text-secondary-400 bg-secondary-100 rounded-md flex-shrink-0">
                {isMac ? '⌘' : 'Ctrl+'}K
              </kbd>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {showSwitcher && !isPhone && <CompanySwitcher isSuperAdmin={user?.role === 'super_admin'} />}

            <LanguageSwitcher variant="compact" />

            <NotificationCenter />

            <div className="relative" ref={userMenuRef}>
              <button
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2 transition-colors ${
                  userMenuOpen ? 'bg-secondary-100' : 'hover:bg-secondary-50'
                }`}
                aria-expanded={userMenuOpen}
                aria-haspopup="true"
                aria-label={`User menu for ${user?.name || 'user'}`}
              >
                <div className="w-9 h-9 bg-gradient-to-br from-primary to-primary-700 rounded-xl flex items-center justify-center text-white font-semibold shadow-sm shadow-primary/20 flex-shrink-0">
                  {user?.name?.charAt(0).toUpperCase() || 'U'}
                </div>
                <div className="hidden lg:block text-left min-w-0">
                  <p className="text-sm font-semibold text-secondary truncate max-w-[120px]">{user?.name}</p>
                  <p className="text-xs text-secondary-500 capitalize">{String(user?.role || "").replace(/_/g, " ")}</p>
                </div>
                <ChevronDown size={16} className={`hidden lg:block text-secondary-400 transition-transform duration-200 flex-shrink-0 ${userMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 mt-2 w-52 bg-white rounded-xl shadow-lg border border-secondary-100 py-1.5 animate-scale-in origin-top-right">
                  <div className="px-4 py-2.5 border-b border-secondary-100 lg:hidden">
                    <p className="font-semibold text-secondary">{user?.name}</p>
                    <p className="text-xs text-secondary-500 capitalize">{String(user?.role || "").replace(/_/g, " ")}</p>
                  </div>
                  <Link
                    to={orgUrl('settings')}
                    className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-secondary-700 hover:bg-secondary-50 transition-colors"
                    onClick={() => setUserMenuOpen(false)}
                  >
                    <Settings size={16} className="text-secondary-400" />
                    {t('nav.settings')}
                  </Link>
                  {user?.role !== 'super_admin' && (user?.role === 'admin' || user?.isOwner) && (
                    <Link
                      to="/license"
                      className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-secondary-700 hover:bg-secondary-50 transition-colors"
                      onClick={() => setUserMenuOpen(false)}
                    >
                      <Shield size={16} className="text-secondary-400" />
                      Licence
                    </Link>
                  )}
                  <button
                    onClick={handleLogout}
                    className="flex items-center gap-2.5 w-full text-left px-4 py-2.5 text-sm text-danger hover:bg-danger-light transition-colors"
                  >
                    <LogOut size={16} />
                    {t('nav.logout')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Mobile search overlay */}
        {mobileSearchOpen && (
          <div className="sm:hidden fixed inset-0 z-50 bg-white animate-fade-in">
            <div className="flex items-center gap-3 h-16 px-4 border-b border-secondary-200">
              <button
                onClick={() => setMobileSearchOpen(false)}
                className="p-2 text-secondary-500 hover:text-secondary-700 rounded-lg transition-colors"
                aria-label="Close search"
              >
                <X size={20} />
              </button>
              <div className="flex-1 flex items-center gap-2 bg-secondary-50 rounded-xl px-3 py-2.5">
                <Search size={18} className="text-secondary-400 flex-shrink-0" />
                <input
                  ref={mobileSearchRef}
                  type="text"
                  placeholder="Search products, invoices..."
                  className="bg-transparent border-none outline-none text-sm w-full text-secondary placeholder:text-secondary-400"
                  aria-label="Search"
                />
              </div>
            </div>
            <div className="p-4 text-center text-secondary-500 text-sm">
              Start typing to search...
            </div>
          </div>
        )}

        {licenceSoon && (
          <div role="status" className="bg-warning-light text-secondary-800 text-sm px-4 lg:px-8 py-2 border-b border-warning/30">
            Your GrowInch licence ends on <b>{new Date(licenceSoon.expires).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' })}</b>
            {' '}({licenceSoon.daysLeft} day{licenceSoon.daysLeft === 1 ? '' : 's'} left). Contact GrowInch to renew.
          </div>
        )}

        {/* Page content */}
        <main className="flex-1 p-4 lg:p-8">
          {/* a page whose module is switched off for this company goes back to the dashboard */}
          {canOpenPath(user, tenant, location.pathname) ? <Outlet /> : <Navigate to="/" replace />}
        </main>

        {/* Footer */}
        <footer className="px-4 lg:px-8 py-4 border-t border-secondary-100 text-center text-xs text-secondary-400">
          GrowInch &copy; {new Date().getFullYear()} • Inventory Management System
        </footer>
      </div>
    </div>
  );
};

export default DashboardLayout;
