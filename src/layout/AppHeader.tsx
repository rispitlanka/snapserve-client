'use client';
import { ThemeToggleButton } from '@/components/common/ThemeToggleButton';
import UserDropdown from '@/components/header/UserDropdown';
// import NotificationDropdown from "@/components/header/NotificationDropdown";
import { useSidebar } from '@/context/SidebarContext';
import { navItems } from '@/layout/navigationConfig';
import type { UserRole } from '@/lib/auth';
import { ROLE_DASHBOARD_ROUTE, getAuthSession } from '@/lib/auth';
import BrandLogo from '@/components/common/BrandLogo';
import { useRestaurantBranding } from '@/hooks/useRestaurantBranding';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, { useCallback, useMemo, useSyncExternalStore } from 'react';

const toTitle = (value: string) =>
  value
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');

const isPathMatch = (pathname: string, basePath: string) =>
  pathname === basePath || pathname.startsWith(`${basePath}/`);

const CUSTOMER_BREADCRUMB_EVENT = 'app:customer-breadcrumb-label-updated';
const SALES_BREADCRUMB_EVENT = 'app:sales-breadcrumb-label-updated';
const PURCHASE_BREADCRUMB_EVENT = 'app:purchase-breadcrumb-label-updated';

const BREADCRUMB_STORAGE_PREFIXES = [
  'customer-breadcrumb:',
  'sales-breadcrumb:',
  'purchase-breadcrumb:',
] as const;

const readBreadcrumbLabelCacheSnapshot = () => {
  if (typeof window === 'undefined') return '';
  try {
    const entries: string[] = [];
    for (let index = 0; index < window.sessionStorage.length; index += 1) {
      const key = window.sessionStorage.key(index);
      if (!key) continue;
      if (!BREADCRUMB_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix)))
        continue;
      const value = window.sessionStorage.getItem(key);
      if (!value) continue;
      entries.push(`${key}:${value}`);
    }
    return entries.sort().join('|');
  } catch {
    return '';
  }
};

const getCustomerBreadcrumbLabel = (customerId: string): string => {
  if (typeof window === 'undefined' || !customerId) return '';
  try {
    return (
      window.sessionStorage.getItem(`customer-breadcrumb:${customerId}`) ?? ''
    ).trim();
  } catch {
    return '';
  }
};

const getSalesBreadcrumbLabel = (salesId: string): string => {
  if (typeof window === 'undefined' || !salesId) return '';
  try {
    return (
      window.sessionStorage.getItem(`sales-breadcrumb:${salesId}`) ?? ''
    ).trim();
  } catch {
    return '';
  }
};

const getPurchaseBreadcrumbLabel = (purchaseId: string): string => {
  if (typeof window === 'undefined' || !purchaseId) return '';
  try {
    return (
      window.sessionStorage.getItem(`purchase-breadcrumb:${purchaseId}`) ?? ''
    ).trim();
  } catch {
    return '';
  }
};

const getPathTailLabels = (pathname: string, basePath: string): string[] => {
  if (!pathname.startsWith(basePath)) return [];
  const tail = pathname.slice(basePath.length).replace(/^\//, '');
  if (!tail) return [];
  return tail
    .split('/')
    .filter(Boolean)
    .map((segment, index) => {
      const decoded = decodeURIComponent(segment);
      if (basePath === '/manage-customers' && index === 0) {
        const customerName = getCustomerBreadcrumbLabel(decoded);
        if (customerName) return customerName;
      }
      if (basePath === '/manage-sales' && index === 0) {
        const invoiceLabel = getSalesBreadcrumbLabel(decoded);
        if (invoiceLabel) return invoiceLabel;
      }
      if (basePath === '/manage-purchases/summary' && index === 0) {
        const referenceLabel = getPurchaseBreadcrumbLabel(decoded);
        if (referenceLabel) return referenceLabel;
      }
      return toTitle(decoded);
    });
};

const AppHeader: React.FC = () => {
  const pathname = usePathname();

  const { isMobileOpen, toggleSidebar, toggleMobileSidebar } = useSidebar();
  const branding = useRestaurantBranding();

  const subscribeToSession = useCallback(() => {
    return () => {
      // No-op subscription. We only need a hydration-safe snapshot.
    };
  }, []);

  const authUserSnapshot = useSyncExternalStore<string>(
    subscribeToSession,
    () => {
      const user = getAuthSession()?.user;
      return user ? `${user.role}::${user.name ?? ''}` : '';
    },
    () => '',
  );

  const breadcrumbLabelSnapshot = useSyncExternalStore<string>(
    (onStoreChange) => {
      if (typeof window === 'undefined') return () => {};
      const handler = () => onStoreChange();
      window.addEventListener(CUSTOMER_BREADCRUMB_EVENT, handler);
      window.addEventListener(SALES_BREADCRUMB_EVENT, handler);
      window.addEventListener(PURCHASE_BREADCRUMB_EVENT, handler);
      window.addEventListener('storage', handler);
      return () => {
        window.removeEventListener(CUSTOMER_BREADCRUMB_EVENT, handler);
        window.removeEventListener(SALES_BREADCRUMB_EVENT, handler);
        window.removeEventListener(PURCHASE_BREADCRUMB_EVENT, handler);
        window.removeEventListener('storage', handler);
      };
    },
    readBreadcrumbLabelCacheSnapshot,
    () => '',
  );

  const currentRole = useMemo<UserRole | null>(() => {
    if (!authUserSnapshot) return null;
    const [rolePart] = authUserSnapshot.split('::');
    if (!rolePart) return null;
    return rolePart as UserRole;
  }, [authUserSnapshot]);

  const logoHomeHref = currentRole
    ? ROLE_DASHBOARD_ROUTE[currentRole]
    : '/signin';

  const breadcrumbs = useMemo(() => {
    void breadcrumbLabelSnapshot;
    const first = 'Dashboard';
    const dashboardPath = currentRole ? ROLE_DASHBOARD_ROUTE[currentRole] : '';
    const visibleNavItems = navItems.filter(
      (item) =>
        !item.roles || (!!currentRole && item.roles.includes(currentRole)),
    );

    const candidates: Array<{
      score: number;
      crumbs: string[];
      basePath: string;
    }> = [];

    for (const item of visibleNavItems) {
      if (item.path && isPathMatch(pathname, item.path)) {
        const tails = getPathTailLabels(pathname, item.path);
        candidates.push({
          score: item.path.length,
          crumbs: [item.name, ...tails],
          basePath: item.path,
        });
      }

      for (const sub of item.subItems ?? []) {
        if (!isPathMatch(pathname, sub.path)) continue;
        const tails = getPathTailLabels(pathname, sub.path);
        candidates.push({
          score: sub.path.length,
          crumbs: [item.name, sub.name, ...tails],
          basePath: sub.path,
        });
      }
    }

    const best = candidates.sort((a, b) => b.score - a.score)[0];

    if (best) {
      const isDefaultDashboard =
        best.crumbs[0] === 'Dashboard' && best.basePath === dashboardPath;
      return isDefaultDashboard ? [first] : [first, ...best.crumbs];
    }

    const rawSegments = pathname.split('/').filter(Boolean);
    if (rawSegments.length === 0) return [first];

    const fallback = rawSegments.map((segment) =>
      toTitle(decodeURIComponent(segment)),
    );
    return [first, ...fallback];
  }, [currentRole, pathname, breadcrumbLabelSnapshot]);

  const handleToggle = () => {
    // POS uses overlay-only sidebar behavior, so always toggle the mobile drawer there.
    if (pathname.startsWith('/pos')) {
      toggleMobileSidebar();
      return;
    }
    if (window.innerWidth >= 1024) {
      if (isMobileOpen) {
        toggleMobileSidebar();
        return;
      }
      toggleSidebar();
    } else {
      toggleMobileSidebar();
    }
  };

  return (
    <header className="sticky top-0 z-99999 flex w-full border-border-default bg-surface-sidebar lg:border-b">
      <div className="flex flex-col items-center justify-between grow lg:flex-row lg:px-6">
        <div className="flex w-full items-center justify-between gap-2 border-b border-gray-200 px-3 py-1.5 dark:border-gray-800 sm:gap-4 lg:justify-normal lg:border-b-0 lg:px-0 lg:py-2">
          <button
            className="z-99999 items-center justify-center rounded-lg border-gray-200 text-gray-500 dark:border-gray-800 dark:text-gray-400 lg:flex h-9 w-9 lg:border"
            onClick={handleToggle}
            aria-label="Toggle Sidebar"
          >
            {isMobileOpen ? (
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M6.21967 7.28131C5.92678 6.98841 5.92678 6.51354 6.21967 6.22065C6.51256 5.92775 6.98744 5.92775 7.28033 6.22065L11.999 10.9393L16.7176 6.22078C17.0105 5.92789 17.4854 5.92788 17.7782 6.22078C18.0711 6.51367 18.0711 6.98855 17.7782 7.28144L13.0597 12L17.7782 16.7186C18.0711 17.0115 18.0711 17.4863 17.7782 17.7792C17.4854 18.0721 17.0105 18.0721 16.7176 17.7792L11.999 13.0607L7.28033 17.7794C6.98744 18.0722 6.51256 18.0722 6.21967 17.7794C5.92678 17.4865 5.92678 17.0116 6.21967 16.7187L10.9384 12L6.21967 7.28131Z"
                  fill="currentColor"
                />
              </svg>
            ) : (
              <svg
                width="16"
                height="12"
                viewBox="0 0 16 12"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M0.583252 1C0.583252 0.585788 0.919038 0.25 1.33325 0.25H14.6666C15.0808 0.25 15.4166 0.585786 15.4166 1C15.4166 1.41421 15.0808 1.75 14.6666 1.75L1.33325 1.75C0.919038 1.75 0.583252 1.41422 0.583252 1ZM0.583252 11C0.583252 10.5858 0.919038 10.25 1.33325 10.25L14.6666 10.25C15.0808 10.25 15.4166 10.5858 15.4166 11C15.4166 11.4142 15.0808 11.75 14.6666 11.75L1.33325 11.75C0.919038 11.75 0.583252 11.4142 0.583252 11ZM1.33325 5.25C0.919038 5.25 0.583252 5.58579 0.583252 6C0.583252 6.41421 0.919038 6.75 1.33325 6.75L7.99992 6.75C8.41413 6.75 8.74992 6.41421 8.74992 6C8.74992 5.58579 8.41413 5.25 7.99992 5.25L1.33325 5.25Z"
                  fill="currentColor"
                />
              </svg>
            )}
            {/* Cross Icon */}
          </button>

          <Link
            href={logoHomeHref}
            className="min-w-0 lg:hidden"
            title={branding.name}
          >
            <div className="flex min-w-0 items-center gap-2">
              <BrandLogo branding={branding} size={30} />
              <span className="truncate text-base font-semibold text-content-primary">
                {branding.name}
              </span>
            </div>
          </Link>
          <div className="flex items-center gap-2 lg:hidden">
            <ThemeToggleButton />
            <UserDropdown />
          </div>

          {/* <div className="hidden lg:block">
            <form>
              <div className="relative">
                <span className="absolute -translate-y-1/2 left-4 top-1/2 pointer-events-none">
                  <svg
                    className="fill-gray-500 dark:fill-gray-400"
                    width="20"
                    height="20"
                    viewBox="0 0 20 20"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path
                      fillRule="evenodd"
                      clipRule="evenodd"
                      d="M3.04175 9.37363C3.04175 5.87693 5.87711 3.04199 9.37508 3.04199C12.8731 3.04199 15.7084 5.87693 15.7084 9.37363C15.7084 12.8703 12.8731 15.7053 9.37508 15.7053C5.87711 15.7053 3.04175 12.8703 3.04175 9.37363ZM9.37508 1.54199C5.04902 1.54199 1.54175 5.04817 1.54175 9.37363C1.54175 13.6991 5.04902 17.2053 9.37508 17.2053C11.2674 17.2053 13.003 16.5344 14.357 15.4176L17.177 18.238C17.4699 18.5309 17.9448 18.5309 18.2377 18.238C18.5306 17.9451 18.5306 17.4703 18.2377 17.1774L15.418 14.3573C16.5365 13.0033 17.2084 11.2669 17.2084 9.37363C17.2084 5.04817 13.7011 1.54199 9.37508 1.54199Z"
                      fill=""
                    />
                  </svg>
                </span>
                <input
                  ref={inputRef}
                  type="text"
                  placeholder="Search or type command..."
                  className="dark:bg-dark-900 h-11 w-full rounded-lg border border-gray-200 bg-transparent py-2.5 pl-12 pr-14 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-800 dark:bg-gray-900 dark:bg-white/3 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800 xl:w-[430px]"
                />

                <button className="absolute right-2.5 top-1/2 inline-flex -translate-y-1/2 items-center gap-0.5 rounded-lg border border-gray-200 bg-gray-50 px-[7px] py-[4.5px] text-xs -tracking-[0.2px] text-gray-500 dark:border-gray-800 dark:bg-white/3 dark:text-gray-400">
                  <span> ⌘ </span>
                  <span> K </span>
                </button>
              </div>
            </form>
          </div> */}

          <nav
            className="hidden min-w-0 lg:flex lg:items-center"
            aria-label="Breadcrumb"
          >
            <ol className="flex min-w-0 items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
              {breadcrumbs.map((crumb, index) => {
                const isLast = index === breadcrumbs.length - 1;
                return (
                  <li
                    key={`${crumb}-${index}`}
                    className="flex min-w-0 items-center gap-2"
                  >
                    {index > 0 ? <span aria-hidden="true">&gt;</span> : null}
                    <span
                      className={`truncate ${
                        isLast
                          ? 'font-semibold text-gray-800 dark:text-white/90'
                          : 'font-medium text-gray-600 dark:text-gray-300'
                      }`}
                    >
                      {crumb}
                    </span>
                  </li>
                );
              })}
            </ol>
          </nav>
        </div>
        <div className="hidden w-full items-center justify-end gap-3 px-5 py-2 lg:flex lg:px-0 lg:shadow-none">
          <div className="flex items-center gap-2">
            {/* <!-- Dark Mode Toggler --> */}
            <ThemeToggleButton />
            {/* <!-- Dark Mode Toggler --> */}

            <UserDropdown />
            {/* <NotificationDropdown /> */}
            {/* <!-- Notification Menu Area --> */}
          </div>
        </div>
      </div>
    </header>
  );
};

export default AppHeader;
