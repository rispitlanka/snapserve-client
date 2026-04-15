"use client";

import { useSidebar } from "@/context/SidebarContext";
import AppLoader from "@/components/common/AppLoader";
import AppHeader from "@/layout/AppHeader";
import AppSidebar from "@/layout/AppSidebar";
import Backdrop from "@/layout/Backdrop";
import { clearAuthSession, getAuthSession, UserRole, AUTH_STORAGE_KEY } from "@/lib/auth";
import { usePathname, useRouter } from "next/navigation";
import React, { useCallback, useEffect, useState } from "react";

const ALLOWED_ROLES: UserRole[] = ["superadmin", "admin", "cashier"];
const PAGE_CONTENT_SHELL_CLASS = "mx-auto max-w-(--breakpoint-2xl) px-4 py-5 md:px-6 md:py-6";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { isExpanded, isMobileOpen } = useSidebar();

  /** Avoid reading localStorage before mount; prevents false /signin redirects on refresh. */
  const [authReady, setAuthReady] = useState(false);
  const [authorizedRole, setAuthorizedRole] = useState<UserRole | null>(null);

  const readSessionRole = useCallback((): UserRole | null => {
    const role = getAuthSession()?.user?.role;
    if (role && ALLOWED_ROLES.includes(role as UserRole)) {
      return role as UserRole;
    }
    return null;
  }, []);

  useEffect(() => {
    setAuthorizedRole(readSessionRole());
    setAuthReady(true);

    const onStorage = (event: StorageEvent) => {
      if (event.key === AUTH_STORAGE_KEY || event.key === null) {
        setAuthorizedRole(readSessionRole());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [readSessionRole]);

  /** Same-tab navigation (e.g. after sign-in) does not fire `storage`; re-read on route changes. */
  useEffect(() => {
    if (!authReady) return;
    setAuthorizedRole(readSessionRole());
  }, [pathname, authReady, readSessionRole]);

  useEffect(() => {
    if (!authReady) return;
    if (!authorizedRole) {
      if (getAuthSession()) clearAuthSession();
      router.replace("/signin");
    }
  }, [authReady, authorizedRole, router]);

  if (!authReady) {
    return <AppLoader fullScreen message="Loading workspace..." />;
  }

  if (!authorizedRole) {
    return null;
  }

  // Dynamic class for main content margin based on sidebar state
  const mainContentMargin = isMobileOpen
    ? "ml-0"
    : isExpanded
      ? "lg:ml-[290px]"
      : "lg:ml-[90px]";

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
    </div>
  );
}
