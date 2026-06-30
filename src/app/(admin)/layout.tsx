'use client';

import RestaurantAdminSetupGate from '@/components/admin/RestaurantAdminSetupGate';
import AppLoader from '@/components/common/AppLoader';
import { useSidebar } from '@/context/SidebarContext';
import AppHeader from '@/layout/AppHeader';
import AppSidebar from '@/layout/AppSidebar';
import Backdrop from '@/layout/Backdrop';
import {
  AUTH_STORAGE_KEY,
  clearAuthSession,
  getAuthSession,
  UserRole,
} from '@/lib/auth';
import React, { useEffect, useMemo, useSyncExternalStore } from 'react';

const ALLOWED_ROLES: UserRole[] = ['superadmin', 'admin', 'cashier'];
const PAGE_CONTENT_SHELL_CLASS =
  'mx-auto max-w-(--breakpoint-2xl) px-4 py-5 md:px-6 md:py-6';

let hasClientHydrated = false;
const hydrationListeners = new Set<() => void>();

const subscribeHydration = (listener: () => void) => {
  hydrationListeners.add(listener);
  return () => hydrationListeners.delete(listener);
};

const getHydrationSnapshot = () => hasClientHydrated;

const getHydrationServerSnapshot = () => false;

if (typeof window !== 'undefined' && !hasClientHydrated) {
  queueMicrotask(() => {
    hasClientHydrated = true;
    hydrationListeners.forEach((listener) => listener());
  });
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isExpanded, isMobileOpen } = useSidebar();
  const isHydrated = useSyncExternalStore(
    subscribeHydration,
    getHydrationSnapshot,
    getHydrationServerSnapshot,
  );

  const authSnapshot = useSyncExternalStore(
    (onStoreChange) => {
      const onStorage = (event: StorageEvent) => {
        if (event.key === AUTH_STORAGE_KEY || event.key === null) {
          onStoreChange();
        }
      };

      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
    },
    () => getAuthSession()?.user?.role ?? '',
    () => '',
  );

  const authorizedRole = useMemo<UserRole | null>(() => {
    if (!authSnapshot) return null;
    return ALLOWED_ROLES.includes(authSnapshot as UserRole)
      ? (authSnapshot as UserRole)
      : null;
  }, [authSnapshot]);

  useEffect(() => {
    if (!isHydrated) return;

    if (!authorizedRole) {
      if (getAuthSession()) clearAuthSession();
      window.location.replace('/signin');
    }
  }, [authorizedRole, isHydrated]);

  if (!isHydrated || !authorizedRole) {
    return <AppLoader fullScreen message="Loading..." />;
  }

  // Dynamic class for main content margin based on sidebar state
  const mainContentMargin = isMobileOpen
    ? 'ml-0'
    : isExpanded
      ? 'lg:ml-[290px]'
      : 'lg:ml-[90px]';

  return (
    <div className="min-h-screen xl:flex">
      {/* Sidebar and Backdrop */}
      <AppSidebar />
      <Backdrop />
      {/* Main Content Area */}
      <div
        className={`flex-1 transition-all  duration-300 ease-in-out ${mainContentMargin}`}
      >
        {/* Header */}
        <AppHeader />
        {/* Page Content */}
        <div className={PAGE_CONTENT_SHELL_CLASS}>{children}</div>
      </div>
      {authorizedRole === 'admin' ? <RestaurantAdminSetupGate /> : null}
    </div>
  );
}
