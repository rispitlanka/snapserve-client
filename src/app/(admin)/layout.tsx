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

  const [sessionVersion, setSessionVersion] = useState(0);

  const readSessionRole = useCallback((): UserRole | null => {
    const role = getAuthSession()?.user?.role;
    if (role && ALLOWED_ROLES.includes(role as UserRole)) {
      return role as UserRole;
    }
    return null;
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === AUTH_STORAGE_KEY || event.key === null) {
        setSessionVersion((prev) => prev + 1);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Trigger re-evaluation on route/storage changes.
  void pathname;
  void sessionVersion;
  const authorizedRole = readSessionRole();

  useEffect(() => {
    if (!authorizedRole) {
      if (getAuthSession()) clearAuthSession();
      router.replace("/signin");
    }
  }, [authorizedRole, router]);

  if (!authorizedRole) {
    return <AppLoader fullScreen message="Loading workspace..." />;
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
