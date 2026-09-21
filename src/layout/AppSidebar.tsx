'use client';
import { navItems, type NavItem } from '@/layout/navigationConfig';
import type { UserRole } from '@/lib/auth';
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from '@/lib/auth';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { useSidebar } from '../context/SidebarContext';
import { ChevronDownIcon } from '../icons/index';
// import SidebarWidget from "./SidebarWidget";

// const othersItems: NavItem[] = [
//   {
//     icon: <PieChartIcon />,
//     name: "Charts",
//     subItems: [
//       { name: "Line Chart", path: "/line-chart", pro: false },
//       { name: "Bar Chart", path: "/bar-chart", pro: false },
//     ],
//   },
//   {
//     icon: <BoxCubeIcon />,
//     name: "UI Elements",
//     subItems: [
//       { name: "Alerts", path: "/alerts", pro: false },
//       { name: "Avatar", path: "/avatars", pro: false },
//       { name: "Badge", path: "/badge", pro: false },
//       { name: "Buttons", path: "/buttons", pro: false },
//       { name: "Images", path: "/images", pro: false },
//       { name: "Videos", path: "/videos", pro: false },
//     ],
//   },
//   {
//     icon: <PlugInIcon />,
//     name: "Authentication",
//     subItems: [
//       { name: "Sign In", path: "/signin", pro: false },
//       { name: "Sign Up", path: "/signup", pro: false },
//     ],
//   },
// ];

type AppSidebarProps = {
  overlayOnly?: boolean;
};

const AppSidebar: React.FC<AppSidebarProps> = ({ overlayOnly = false }) => {
  const { isExpanded, isMobileOpen } = useSidebar();
  const pathname = usePathname();
  const isCollapsedDesktop = !isExpanded && !isMobileOpen;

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

  const authUser = useMemo(() => {
    if (!authUserSnapshot) return null;
    const [rolePart, ...nameParts] = authUserSnapshot.split('::');
    if (!rolePart) return null;
    return {
      role: rolePart as UserRole,
      name: nameParts.join('::'),
    };
  }, [authUserSnapshot]);

  const userRole = authUser?.role ?? null;

  const logoHomeHref =
    userRole && ROLE_DASHBOARD_ROUTE[userRole]
      ? ROLE_DASHBOARD_ROUTE[userRole]
      : '/signin';

  const visibleNavItems = useMemo(
    () =>
      navItems.filter(
        (item) => !item.roles || (!!userRole && item.roles.includes(userRole)),
      ),
    [userRole],
  );

  const [flyoutMenu, setFlyoutMenu] = useState<{
    nav: NavItem;
    index: number;
    menuType: 'main' | 'others';
    top: number;
    left: number;
  } | null>(null);
  const flyoutCloseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  const clearFlyoutCloseTimeout = useCallback(() => {
    if (!flyoutCloseTimeoutRef.current) return;
    clearTimeout(flyoutCloseTimeoutRef.current);
    flyoutCloseTimeoutRef.current = null;
  }, []);

  const scheduleFlyoutClose = useCallback(() => {
    clearFlyoutCloseTimeout();
    flyoutCloseTimeoutRef.current = setTimeout(() => setFlyoutMenu(null), 120);
  }, [clearFlyoutCloseTimeout]);

  const openFlyout = useCallback(
    (
      nav: NavItem,
      index: number,
      menuType: 'main' | 'others',
      anchor: HTMLElement,
    ) => {
      if (!nav.subItems?.length) return;
      clearFlyoutCloseTimeout();
      const rect = anchor.getBoundingClientRect();
      setFlyoutMenu({
        nav,
        index,
        menuType,
        top: Math.max(12, rect.top),
        left: rect.right + 10,
      });
    },
    [clearFlyoutCloseTimeout],
  );

  const renderMenuItems = (
    navItems: NavItem[],
    menuType: 'main' | 'others',
  ) => {
    const firstPathIndex = navItems.reduce<Record<string, number>>(
      (acc, item, idx) => {
        if (item.path && acc[item.path] === undefined) {
          acc[item.path] = idx;
        }
        return acc;
      },
      {},
    );

    return (
      <ul className="flex flex-col gap-4">
        {navItems.map((nav, index) => {
          const NavIcon = nav.icon;
          const navHasActiveSubItem =
            Boolean(nav.subItems) &&
            nav.subItems!.some((subItem) => isActive(subItem.path));

          const isPrimaryRouteMatch =
            Boolean(nav.path) && firstPathIndex[nav.path as string] === index;

          const navIsActive =
            Boolean(nav.path) &&
            isPrimaryRouteMatch &&
            isActive(nav.path as string);

          const parentActiveClass =
            navIsActive ||
            (resolvedOpenSubmenu?.type === menuType &&
              resolvedOpenSubmenu?.index === index &&
              !navHasActiveSubItem);
          return (
            <li key={nav.name}>
              {nav.subItems ? (
                isCollapsedDesktop ? (
                  <button
                    type="button"
                    className={`menu-item group ${
                      parentActiveClass
                        ? 'menu-item-active'
                        : 'menu-item-inactive'
                    } relative lg:justify-center`}
                    aria-label={nav.name}
                    aria-haspopup="menu"
                    aria-expanded={Boolean(
                      flyoutMenu &&
                      flyoutMenu.menuType === menuType &&
                      flyoutMenu.index === index,
                    )}
                    title={nav.name}
                    onMouseEnter={(e) =>
                      openFlyout(nav, index, menuType, e.currentTarget)
                    }
                    onFocus={(e) =>
                      openFlyout(nav, index, menuType, e.currentTarget)
                    }
                    onMouseLeave={scheduleFlyoutClose}
                  >
                    <span
                      className={
                        parentActiveClass
                          ? 'menu-item-icon-active'
                          : 'menu-item-icon-inactive'
                      }
                    >
                      <NavIcon />
                    </span>
                    <span className="pointer-events-none absolute left-full ml-3 rounded-md bg-gray-900 px-2 py-1 text-xs text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 dark:bg-gray-100 dark:text-gray-900">
                      {nav.name}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSubmenuToggle(index, menuType)}
                    className={`menu-item group  ${
                      parentActiveClass
                        ? 'menu-item-active'
                        : 'menu-item-inactive'
                    } cursor-pointer ${
                      !isExpanded && !isMobileOpen
                        ? 'lg:justify-center'
                        : 'lg:justify-start'
                    }`}
                    aria-expanded={
                      resolvedOpenSubmenu?.type === menuType &&
                      resolvedOpenSubmenu?.index === index
                    }
                    aria-controls={`submenu-${menuType}-${index}`}
                  >
                    <span
                      className={` ${
                        parentActiveClass
                          ? 'menu-item-icon-active'
                          : 'menu-item-icon-inactive'
                      }`}
                    >
                      <NavIcon />
                    </span>
                    {(isExpanded || isMobileOpen) && (
                      <span className={`menu-item-text`}>{nav.name}</span>
                    )}
                    {(isExpanded || isMobileOpen) && (
                      <ChevronDownIcon
                        className={`ml-auto w-5 h-5 transition-transform duration-200  ${
                          resolvedOpenSubmenu?.type === menuType &&
                          resolvedOpenSubmenu?.index === index
                            ? 'rotate-180 text-brand-500'
                            : ''
                        }`}
                      />
                    )}
                  </button>
                )
              ) : (
                nav.path && (
                  <Link
                    href={nav.path}
                    className={`menu-item group ${
                      navIsActive ? 'menu-item-active' : 'menu-item-inactive'
                    } ${isCollapsedDesktop ? 'relative lg:justify-center' : ''}`}
                    title={isCollapsedDesktop ? nav.name : undefined}
                  >
                    <span
                      className={`${
                        navIsActive
                          ? 'menu-item-icon-active'
                          : 'menu-item-icon-inactive'
                      }`}
                    >
                      <NavIcon />
                    </span>
                    {(isExpanded || isMobileOpen) && (
                      <span className={`menu-item-text`}>{nav.name}</span>
                    )}
                    {isCollapsedDesktop ? (
                      <span className="pointer-events-none absolute left-full ml-3 rounded-md bg-gray-900 px-2 py-1 text-xs text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 dark:bg-gray-100 dark:text-gray-900">
                        {nav.name}
                      </span>
                    ) : null}
                  </Link>
                )
              )}
              {nav.subItems && (isExpanded || isMobileOpen) && (
                <div
                  id={`submenu-${menuType}-${index}`}
                  ref={(el) => {
                    subMenuRefs.current[`${menuType}-${index}`] = el;
                  }}
                  className="overflow-hidden transition-all duration-300"
                  style={{
                    height:
                      resolvedOpenSubmenu?.type === menuType &&
                      resolvedOpenSubmenu?.index === index
                        ? `${subMenuHeight[`${menuType}-${index}`]}px`
                        : '0px',
                  }}
                >
                  <ul className="mt-2 ml-6 space-y-1" role="menu">
                    {nav.subItems.map((subItem) => (
                      <li key={subItem.name}>
                        {(() => {
                          const SubIcon = subItem.icon ?? NavIcon;
                          return (
                            <Link
                              href={subItem.path}
                              className={`menu-dropdown-item ${
                                isActive(subItem.path)
                                  ? 'menu-dropdown-item-active'
                                  : 'menu-dropdown-item-inactive'
                              } flex items-center gap-2`}
                              role="menuitem"
                            >
                              <span className="inline-flex size-4 items-center justify-center text-current">
                                <SubIcon />
                              </span>
                              <span>{subItem.name}</span>
                              <span className="flex items-center gap-1 ml-auto">
                                {subItem.new && (
                                  <span
                                    className={`ml-auto ${
                                      isActive(subItem.path)
                                        ? 'menu-dropdown-badge-active'
                                        : 'menu-dropdown-badge-inactive'
                                    } menu-dropdown-badge `}
                                  >
                                    new
                                  </span>
                                )}
                                {subItem.pro && (
                                  <span
                                    className={`ml-auto ${
                                      isActive(subItem.path)
                                        ? 'menu-dropdown-badge-active'
                                        : 'menu-dropdown-badge-inactive'
                                    } menu-dropdown-badge `}
                                  >
                                    pro
                                  </span>
                                )}
                              </span>
                            </Link>
                          );
                        })()}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    );
  };

  const [openSubmenu, setOpenSubmenu] = useState<{
    type: 'main' | 'others';
    index: number;
  } | null>(null);
  const [subMenuHeight, setSubMenuHeight] = useState<Record<string, number>>(
    {},
  );
  const subMenuRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const allNavPaths = useMemo(() => {
    const paths: string[] = [];
    for (const item of visibleNavItems) {
      if (item.path) paths.push(item.path);
      item.subItems?.forEach((subItem) => paths.push(subItem.path));
    }
    return paths;
  }, [visibleNavItems]);

  const activePath = useMemo(() => {
    const matches = allNavPaths.filter(
      (path) => pathname === path || pathname.startsWith(`${path}/`),
    );
    if (matches.length === 0) return null;
    return matches.sort((a, b) => b.length - a.length)[0] ?? null;
  }, [allNavPaths, pathname]);

  const isActive = useCallback(
    (path: string) => activePath === path,
    [activePath],
  );

  const activeSubmenu = useMemo(() => {
    if (!activePath) return null;

    const index = visibleNavItems.findIndex((item) =>
      item.subItems?.some((subItem) => subItem.path === activePath),
    );

    if (index === -1) {
      return null;
    }

    return { type: 'main' as const, index };
  }, [activePath, visibleNavItems]);

  const resolvedOpenSubmenu = openSubmenu ?? activeSubmenu;

  // Note: flyoutMenu is only rendered when `isCollapsedDesktop` is true
  // so clearing it imperatively is unnecessary; keep the state and
  // rely on conditional rendering instead of calling setState in an effect.

  useEffect(() => {
    return () => clearFlyoutCloseTimeout();
  }, [clearFlyoutCloseTimeout]);

  useEffect(() => {
    // Measure submenu height for both explicitly opened menus and auto-opened active route menus.
    if (resolvedOpenSubmenu !== null) {
      const key = `${resolvedOpenSubmenu.type}-${resolvedOpenSubmenu.index}`;
      if (subMenuRefs.current[key]) {
        setSubMenuHeight((prevHeights) => ({
          ...prevHeights,
          [key]: subMenuRefs.current[key]?.scrollHeight || 0,
        }));
      }
    }
  }, [resolvedOpenSubmenu]);

  const handleSubmenuToggle = (index: number, menuType: 'main' | 'others') => {
    setOpenSubmenu((prevOpenSubmenu) => {
      if (
        prevOpenSubmenu &&
        prevOpenSubmenu.type === menuType &&
        prevOpenSubmenu.index === index
      ) {
        return null;
      }
      return { type: menuType, index };
    });
  };

  const sidebarWidthClass = overlayOnly
    ? 'w-[290px]'
    : isExpanded || isMobileOpen
      ? 'w-[290px]'
      : 'w-16';
  const sidebarVisibilityClass = overlayOnly
    ? isMobileOpen
      ? 'translate-x-0'
      : '-translate-x-full'
    : `${isMobileOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0`;
  const sidebarPaddingClass = isCollapsedDesktop ? 'px-2' : 'px-5';

  return (
    <aside
      className={`fixed top-0 left-0 z-50 mt-12 flex h-screen flex-col border-r border-border-default bg-surface-sidebar text-content-primary transition-all duration-300 ease-in-out lg:mt-0 ${sidebarWidthClass} ${sidebarVisibilityClass} ${sidebarPaddingClass}`}
    >
      <div
        className={`flex ${isCollapsedDesktop ? 'py-4' : 'py-8'} ${
          !isExpanded && !isMobileOpen ? 'lg:justify-center' : 'justify-start'
        }`}
      >
        <Link href={logoHomeHref}>
          {isExpanded || isMobileOpen ? (
            <div className="flex items-center gap-3">
              <Image
                src="/images/logo/logo-icon.svg"
                alt="Snapserve"
                width={32}
                height={32}
                loading="eager"
              />
              <span className="text-xl font-semibold text-gray-900 dark:text-white">
                Snapserve
              </span>
            </div>
          ) : (
            <Image
              src="/images/logo/logo-icon.svg"
              alt="Snapserve"
              width={28}
              height={28}
              loading="eager"
            />
          )}
        </Link>
      </div>
      <div className="flex h-full flex-col overflow-y-auto duration-300 ease-linear no-scrollbar">
        <nav className="mb-6">
          <div className="flex flex-col gap-4">
            <div>{renderMenuItems(visibleNavItems, 'main')}</div>

            {/* <div className="">
              <h2
                className={`mb-4 text-xs uppercase flex leading-[20px] text-gray-400 ${
                  !isExpanded && !isMobileOpen
                    ? "lg:justify-center"
                    : "justify-start"
                }`}
              >
                {isExpanded || isMobileOpen ? (
                  "Others"
                ) : (
                  <HorizontaLDots />
                )}
              </h2>
              {renderMenuItems(othersItems, "others")}
            </div> */}
          </div>
        </nav>
        {/* {isExpanded || isMobileOpen ? <SidebarWidget /> : null} */}
      </div>
      {isCollapsedDesktop && flyoutMenu?.nav.subItems?.length
        ? createPortal(
            <div
              className="fixed z-50 w-64 overflow-hidden rounded-xl border border-border-default bg-surface-raised p-2 shadow-2xl transition-all duration-200"
              style={{
                top: flyoutMenu.top,
                left: flyoutMenu.left,
              }}
              role="menu"
              aria-label={`${flyoutMenu.nav.name} submenu`}
              onMouseEnter={clearFlyoutCloseTimeout}
              onMouseLeave={scheduleFlyoutClose}
            >
              <p className="px-2 py-1.5 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                {flyoutMenu.nav.name}
              </p>
              <ul className="space-y-1">
                {flyoutMenu.nav.subItems.map((subItem) => (
                  <li key={subItem.path}>
                    {(() => {
                      const FlyoutIcon = subItem.icon ?? flyoutMenu.nav.icon;
                      return (
                        <Link
                          href={subItem.path}
                          className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                            isActive(subItem.path)
                              ? 'bg-brand-primary-soft text-brand-primary dark:bg-brand-primary/15 dark:text-brand-primary'
                              : 'text-content-secondary hover:bg-surface-subtle dark:text-content-secondary dark:hover:bg-white/10 dark:hover:text-content-primary'
                          }`}
                          role="menuitem"
                          onClick={() => setFlyoutMenu(null)}
                        >
                          <span className="inline-flex size-4 items-center justify-center text-current">
                            <FlyoutIcon />
                          </span>
                          <span className="truncate">{subItem.name}</span>
                        </Link>
                      );
                    })()}
                  </li>
                ))}
              </ul>
            </div>,
            document.body,
          )
        : null}
    </aside>
  );
};

export default AppSidebar;
