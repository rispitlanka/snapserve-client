"use client";
import { navItems, type NavItem } from "@/layout/navigationConfig";
import type { UserRole } from "@/lib/auth";
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from "@/lib/auth";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import React, {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import { useSidebar } from "../context/SidebarContext";
import { ChevronDownIcon } from "../icons/index";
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

  const subscribeToSession = useCallback(() => {
    return () => {
      // No-op subscription. We only need a hydration-safe snapshot.
    };
  }, []);

  const authUserSnapshot = useSyncExternalStore<string>(
    subscribeToSession,
    () => {
      const user = getAuthSession()?.user;
      return user ? `${user.role}::${user.name ?? ""}` : "";
    },
    () => ""
  );

  const authUser = useMemo(() => {
    if (!authUserSnapshot) return null;
    const [rolePart, ...nameParts] = authUserSnapshot.split("::");
    if (!rolePart) return null;
    return {
      role: rolePart as UserRole,
      name: nameParts.join("::"),
    };
  }, [authUserSnapshot]);

  const userRole = authUser?.role ?? null;

  const logoHomeHref =
    userRole && ROLE_DASHBOARD_ROUTE[userRole] ? ROLE_DASHBOARD_ROUTE[userRole] : "/signin";

  const visibleNavItems = useMemo(
    () => navItems.filter((item) => !item.roles || (!!userRole && item.roles.includes(userRole))),
    [userRole]
  );

  const renderMenuItems = (
    navItems: NavItem[],
    menuType: "main" | "others"
  ) => {
    const firstPathIndex = navItems.reduce<Record<string, number>>((acc, item, idx) => {
      if (item.path && acc[item.path] === undefined) {
        acc[item.path] = idx;
      }
      return acc;
    }, {});

    return (
    <ul className="flex flex-col gap-4">
      {navItems.map((nav, index) => {
        const NavIcon = nav.icon;
        const isPrimaryRouteMatch =
          Boolean(nav.path) && firstPathIndex[nav.path as string] === index;

        const navIsActive = Boolean(nav.path) && isPrimaryRouteMatch && isActive(nav.path as string);

        const subMenuActive =
          Boolean(nav.subItems) &&
          nav.subItems!.some((subItem) => isActive(subItem.path));
        const collapsedDefaultPath = nav.subItems?.[0]?.path;

        return (
        <li key={nav.name}>
          {nav.subItems ? (
            !isExpanded && !isMobileOpen && collapsedDefaultPath ? (
              <Link
                href={collapsedDefaultPath}
                className={`menu-item group ${
                  subMenuActive ? "menu-item-active" : "menu-item-inactive"
                } lg:justify-center`}
                aria-label={nav.name}
                title={nav.name}
              >
                <span
                  className={
                    subMenuActive ? "menu-item-icon-active" : "menu-item-icon-inactive"
                  }
                >
                  <NavIcon />
                </span>
              </Link>
            ) : (
            <button
              onClick={() => handleSubmenuToggle(index, menuType)}
              className={`menu-item group  ${
                resolvedOpenSubmenu?.type === menuType &&
                resolvedOpenSubmenu?.index === index
                  ? "menu-item-active"
                  : "menu-item-inactive"
              } cursor-pointer ${
                !isExpanded && !isMobileOpen
                  ? "lg:justify-center"
                  : "lg:justify-start"
              }`}
            >
              <span
                className={` ${
                  resolvedOpenSubmenu?.type === menuType &&
                  resolvedOpenSubmenu?.index === index
                    ? "menu-item-icon-active"
                    : "menu-item-icon-inactive"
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
                      ? "rotate-180 text-brand-500"
                      : ""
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
                  navIsActive ? "menu-item-active" : "menu-item-inactive"
                }`}
              >
                <span
                  className={`${
                    navIsActive
                      ? "menu-item-icon-active"
                      : "menu-item-icon-inactive"
                  }`}
                >
                  <NavIcon />
                </span>
                {(isExpanded || isMobileOpen) && (
                  <span className={`menu-item-text`}>{nav.name}</span>
                )}
              </Link>
            )
          )}
          {nav.subItems && (isExpanded || isMobileOpen) && (
            <div
              ref={(el) => {
                subMenuRefs.current[`${menuType}-${index}`] = el;
              }}
              className="overflow-hidden transition-all duration-300"
              style={{
                height:
                  resolvedOpenSubmenu?.type === menuType &&
                  resolvedOpenSubmenu?.index === index
                    ? `${subMenuHeight[`${menuType}-${index}`]}px`
                    : "0px",
              }}
            >
              <ul className="mt-2 ml-6 space-y-1">
                {nav.subItems.map((subItem) => (
                  <li key={subItem.name}>
                    <Link
                      href={subItem.path}
                      className={`menu-dropdown-item ${
                        isActive(subItem.path)
                          ? "menu-dropdown-item-active"
                          : "menu-dropdown-item-inactive"
                      }`}
                    >
                      {subItem.name}
                      <span className="flex items-center gap-1 ml-auto">
                        {subItem.new && (
                          <span
                            className={`ml-auto ${
                              isActive(subItem.path)
                                ? "menu-dropdown-badge-active"
                                : "menu-dropdown-badge-inactive"
                            } menu-dropdown-badge `}
                          >
                            new
                          </span>
                        )}
                        {subItem.pro && (
                          <span
                            className={`ml-auto ${
                              isActive(subItem.path)
                                ? "menu-dropdown-badge-active"
                                : "menu-dropdown-badge-inactive"
                            } menu-dropdown-badge `}
                          >
                            pro
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </li>
      )})}
    </ul>
    );
  };

  const [openSubmenu, setOpenSubmenu] = useState<{
    type: "main" | "others";
    index: number;
  } | null>(null);
  const [subMenuHeight, setSubMenuHeight] = useState<Record<string, number>>(
    {}
  );
  const subMenuRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // const isActive = (path: string) => path === pathname;
  const isActive = useCallback((path: string) => path === pathname, [pathname]);

  const activeSubmenu = useMemo(() => {
    const index = visibleNavItems.findIndex(
      (item) => item.subItems?.some((subItem) => subItem.path === pathname)
    );

    if (index === -1) {
      return null;
    }

    return { type: "main" as const, index };
  }, [pathname, visibleNavItems]);

  const resolvedOpenSubmenu = openSubmenu;

  useEffect(() => {
    // Keep current route's submenu open on navigation,
    // while still allowing manual collapse/expand on click.
    setOpenSubmenu(activeSubmenu);
  }, [activeSubmenu]);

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

  const handleSubmenuToggle = (index: number, menuType: "main" | "others") => {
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
    ? "w-[290px]"
    : isExpanded || isMobileOpen
      ? "w-[290px]"
      : "w-[90px]";
  const sidebarVisibilityClass = overlayOnly
    ? isMobileOpen
      ? "translate-x-0"
      : "-translate-x-full"
    : `${isMobileOpen ? "translate-x-0" : "-translate-x-full"} lg:translate-x-0`;

  return (
    <aside
      className={`fixed mt-16 flex flex-col lg:mt-0 top-0 px-5 left-0 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-900 h-screen transition-all duration-300 ease-in-out z-50 border-r border-gray-200 ${sidebarWidthClass} ${sidebarVisibilityClass}`}
    >
      <div
        className={`py-8 flex  ${
          !isExpanded && !isMobileOpen ? "lg:justify-center" : "justify-start"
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
              width={32}
              height={32}
              loading="eager"
            />
          )}
        </Link>
      </div>
      <div className="flex h-full flex-col overflow-y-auto duration-300 ease-linear no-scrollbar">
        <nav className="mb-6">
          <div className="flex flex-col gap-4">
            <div>{renderMenuItems(visibleNavItems, "main")}</div>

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
    </aside>
  );
};

export default AppSidebar;
