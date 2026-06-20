import {
    BoxCubeIcon,
    BoxIcon,
    BrandIcon,
    DocsIcon,
    DollarLineIcon,
    GridIcon,
    GroupIcon,
    ListIcon,
    MenuFoodIcon,
    PendingIcon,
    PieChartIcon,
    PlugInIcon,
    PlusIcon,
    ReceiptIcon,
    SubcategoryIcon,
    SupplierIcon,
    TableIcon,
    TaskIcon,
    UserIcon,
} from "@/icons";
import type { UserRole } from "@/lib/auth";
import type React from "react";

export type NavSubItem = {
  name: string;
  path: string;
  icon?: React.ComponentType;
  pro?: boolean;
  new?: boolean;
};

export type NavItem = {
  name: string;
  icon: React.ComponentType;
  path?: string;
  roles?: UserRole[];
  subItems?: NavSubItem[];
};

export const navItems: NavItem[] = [
  {
    icon: GridIcon,
    name: "Dashboard",
    path: "/superadmin-dashboard",
    roles: ["superadmin"],
  },
  {
    icon: BoxCubeIcon,
    name: "Restaurants",
    path: "/manage-restaurent",
    roles: ["superadmin"],
  },
  {
    icon: GroupIcon,
    name: "Users",
    path: "/manage-restaurant-admins",
    roles: ["superadmin"],
  },
  {
    icon: PieChartIcon,
    name: "Reports",
    path: "/reports",
    roles: ["superadmin"],
  },
  {
    icon: DollarLineIcon,
    name: "Subscriptions",
    path: "/subscriptions",
    roles: ["superadmin"],
  },
  {
    icon: GridIcon,
    name: "Dashboard",
    path: "/admin-dashboard",
    roles: ["admin"],
  },
  {
    icon: UserIcon,
    name: "Staffs",
    path: "/manage-staff",
    roles: ["admin"],
  },
  {
    icon: SupplierIcon,
    name: "Suppliers",
    path: "/manage-suppliers",
    roles: ["admin"],
  },
  {
    icon: BoxIcon,
    name: "Inventory",
    subItems: [
      { name: "Items", path: "/manage-inventory/items", icon: BoxIcon },
      { name: "Brands", path: "/manage-inventory/brands", icon: BrandIcon },
      { name: "Categories", path: "/manage-inventory/categories", icon: ListIcon },
      { name: "Sub-categories", path: "/manage-inventory/sub-categories", icon: SubcategoryIcon },
    ],
    roles: ["admin"],
  },
  {
    icon: BoxCubeIcon,
    name: "Assets",
    subItems: [
      { name: "Categories", path: "/manage-assets/categories", icon: SubcategoryIcon },
      { name: "Locations", path: "/manage-assets/locations", icon: TableIcon },
      { name: "Items", path: "/manage-assets/items", icon: BoxIcon },
    ],
    roles: ["admin"],
  },
  {
    icon: ReceiptIcon,
    name: "Purchases",
    subItems: [
      { name: "Summary", path: "/manage-purchases/summary", icon: ListIcon },
      { name: "Invoice", path: "/manage-purchases/invoice", icon: DocsIcon },
      { name: "Settlement", path: "/manage-purchases/settlement", icon: DollarLineIcon },
    ],
    roles: ["admin"],
  },
  {
    icon: DollarLineIcon,
    name: "Expenses",
    path: "/manage-expenses",
    roles: ["admin"],
  },
  {
    icon: PieChartIcon,
    name: "Sales",
    path: "/manage-sales",
    roles: ["admin"],
  },
  {
    icon: PieChartIcon,
    name: "Reports",
    subItems: [
      { name: "Sales", path: "/reports/sales", icon: ReceiptIcon },
      { name: "Customer Sales", path: "/reports/customer-sales", icon: GroupIcon },
      { name: "Product Summary", path: "/reports/menu-sales", icon: MenuFoodIcon },
      { name: "Inventory Usage", path: "/reports/inventory-usage", icon: BoxIcon },
      { name: "Purchase Report", path: "/reports/purchase", icon: ReceiptIcon },
      { name: "Profit & Loss", path: "/reports/profit-and-loss", icon: DollarLineIcon },
    ],
    roles: ["admin"],
  },
  {
    icon: MenuFoodIcon,
    name: "Menu",
    subItems: [
      { name: "Menu List", path: "/manage-menu/list", icon: ListIcon },
      { name: "Category", path: "/manage-menu/category", icon: SubcategoryIcon },
      { name: "Variant", path: "/manage-menu/variant", icon: BrandIcon },
      { name: "Add On", path: "/manage-menu/add-on", icon: PlusIcon },
    ],
    roles: ["admin"],
  },
  {
    icon: GroupIcon,
    name: "Customers",
    subItems: [
      { name: "Manage Customers", path: "/manage-customers", icon: GroupIcon },
      { name: "Credit Settlement", path: "/manage-customers/credit-settlement", icon: DollarLineIcon },
    ],
    roles: ["admin"],
  },
  {
    icon: PlugInIcon,
    name: "Settings",
    subItems: [
      { name: "Global Print Templates", path: "/super-admin/settings/print-config", icon: DocsIcon },
    ],
    roles: ["superadmin"],
  },
  {
    icon: PlugInIcon,
    name: "Settings",
    subItems: [
      { name: "Restaurant Details", path: "/settings/restaurant-details", icon: BoxCubeIcon },
      { name: "System Controls", path: "/settings/system-controls", icon: PlugInIcon },
      { name: "Registers", path: "/settings/registers", icon: TaskIcon },
      { name: "Tables", path: "/settings/tables", icon: TableIcon },
      { name: "Bill Print Settings", path: "/settings/printing", icon: DocsIcon },
    ],
    roles: ["admin"],
  },
  {
    icon: GridIcon,
    name: "Dashboard",
    path: "/cashier-dashboard",
    roles: ["cashier"],
  },
  {
    icon: UserIcon,
    name: "Customers",
    subItems: [
      { name: "Manage Customers", path: "/manage-customers", icon: GroupIcon },
      { name: "Credit Settlement", path: "/manage-customers/credit-settlement", icon: DollarLineIcon },
    ],
    roles: ["cashier"],
  },
  {
    icon: TaskIcon,
    name: "Main Sales",
    subItems: [
      { name: "Sales Summary", path: "/manage-sales", icon: PieChartIcon },
      { name: "New Bill", path: "/pos", icon: DocsIcon },
    ],
    roles: ["cashier"],
  },
  {
    icon: PendingIcon,
    name: "Petty Cash",
    path: "/manage-petty-cash",
    roles: ["cashier"],
  },
];
