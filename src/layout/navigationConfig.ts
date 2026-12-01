import {
  AddOnIcon,
  AdminUsersIcon,
  AssetsIcon,
  BoxIcon,
  BrandIcon,
  CategoryIcon,
  CreditSettlementIcon,
  CustomersIcon,
  DashboardIcon,
  DeliveryIcon,
  DiningTableIcon,
  InvoiceIcon,
  MenuFoodIcon,
  MenuSalesIcon,
  NotesIcon,
  PettyCashIcon,
  PendingIcon,
  PosIcon,
  PrinterIcon,
  ProfitLossIcon,
  ReceiptIcon,
  PurchasesIcon,
  RegisterIcon,
  ReportsIcon,
  RestaurantDetailsIcon,
  RestaurantIcon,
  SalesIcon,
  SalesReportIcon,
  SettingsIcon,
  StaffIcon,
  SubcategoryIcon,
  SubscriptionsIcon,
  SummaryIcon,
  SupplierIcon,
  SystemControlsIcon,
  VariantIcon,
  WalletIcon,
  WarehouseIcon,
} from '@/icons';
import type { UserRole } from '@/lib/auth';
import type React from 'react';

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
    icon: DashboardIcon,
    name: 'Dashboard',
    path: '/superadmin-dashboard',
    roles: ['superadmin'],
  },
  {
    icon: RestaurantIcon,
    name: 'Restaurants',
    path: '/manage-restaurent',
    roles: ['superadmin'],
  },
  {
    icon: AdminUsersIcon,
    name: 'Users',
    path: '/manage-restaurant-admins',
    roles: ['superadmin'],
  },
  {
    icon: ReportsIcon,
    name: 'Reports',
    path: '/reports',
    roles: ['superadmin'],
  },
  {
    icon: SubscriptionsIcon,
    name: 'Subscriptions',
    path: '/subscriptions',
    roles: ['superadmin'],
  },
  {
    icon: DashboardIcon,
    name: 'Dashboard',
    path: '/admin-dashboard',
    roles: ['admin'],
  },
  {
    icon: SalesIcon,
    name: 'Sales',
    subItems: [
      { name: 'Sales Summary', path: '/manage-sales', icon: SalesReportIcon },
      { name: 'Pending Summary', path: '/public-orders', icon: PendingIcon },
      {
        name: 'Cleared Orders',
        path: '/manage-cleared-orders',
        icon: ReceiptIcon,
      },
    ],
    roles: ['admin'],
  },
  {
    icon: WalletIcon,
    name: 'Expenses',
    path: '/manage-expenses',
    roles: ['admin'],
  },

  {
    // POS logins (admin, cashier, waiter). Payroll staff are under Staff & Payroll.
    icon: AdminUsersIcon,
    name: 'User accounts',
    path: '/manage-staff',
    roles: ['admin'],
  },
  {
    icon: StaffIcon,
    name: 'Staff & Payroll',
    subItems: [
      { name: 'Employees', path: '/manage-employees', icon: StaffIcon },
      { name: 'Attendance', path: '/attendance', icon: NotesIcon },
      {
        name: 'Monthly attendance',
        path: '/attendance/monthly',
        icon: SummaryIcon,
      },
      {
        name: 'Salary advances',
        path: '/manage-advances',
        icon: WalletIcon,
      },
      { name: 'Payroll', path: '/payroll', icon: InvoiceIcon },
    ],
    roles: ['admin'],
  },
  {
    icon: SupplierIcon,
    name: 'Suppliers',
    path: '/manage-suppliers',
    roles: ['admin'],
  },
  {
    icon: BoxIcon,
    name: 'Inventory',
    subItems: [
      { name: 'Items', path: '/manage-inventory/items', icon: BoxIcon },
      { name: 'Brands', path: '/manage-inventory/brands', icon: BrandIcon },
      {
        name: 'Categories',
        path: '/manage-inventory/categories',
        icon: CategoryIcon,
      },
      {
        name: 'Sub-categories',
        path: '/manage-inventory/sub-categories',
        icon: SubcategoryIcon,
      },
    ],
    roles: ['admin'],
  },
  {
    icon: MenuFoodIcon,
    name: 'Menu',
    subItems: [
      { name: 'Menu List', path: '/manage-menu/list', icon: MenuFoodIcon },
      { name: 'Category', path: '/manage-menu/category', icon: CategoryIcon },
      { name: 'Variant', path: '/manage-menu/variant', icon: VariantIcon },
      { name: 'Add On', path: '/manage-menu/add-on', icon: AddOnIcon },
    ],
    roles: ['admin'],
  },
  {
    icon: ReportsIcon,
    name: 'Reports',
    subItems: [
      { name: 'Sales', path: '/reports/sales', icon: SalesReportIcon },
      {
        name: 'Customer Sales',
        path: '/reports/customer-sales',
        icon: CustomersIcon,
      },
      {
        name: 'Product Summary',
        path: '/reports/menu-sales',
        icon: MenuSalesIcon,
      },
      {
        name: 'Inventory Usage',
        path: '/reports/inventory-usage',
        icon: WarehouseIcon,
      },
      { name: 'Purchase ', path: '/reports/purchase', icon: PurchasesIcon },
      { name: 'Expense', path: '/reports/expenses', icon: ReceiptIcon },
      {
        name: 'Closed Registers',
        path: '/reports/closed-registers',
        icon: RegisterIcon,
      },
      {
        name: 'Profit & Loss',
        path: '/reports/profit-and-loss',
        icon: ProfitLossIcon,
      },
      {
        name: 'Employee statement',
        path: '/reports/employee-statement',
        icon: StaffIcon,
      },
      { name: 'Payroll', path: '/reports/payroll', icon: InvoiceIcon },
    ],
    roles: ['admin'],
  },
  {
    icon: AssetsIcon,
    name: 'Assets',
    subItems: [
      {
        name: 'Categories',
        path: '/manage-assets/categories',
        icon: CategoryIcon,
      },
      {
        name: 'Locations',
        path: '/manage-assets/locations',
        icon: WarehouseIcon,
      },
      { name: 'Items', path: '/manage-assets/items', icon: AssetsIcon },
    ],
    roles: ['admin'],
  },
  {
    icon: PurchasesIcon,
    name: 'Purchases',
    subItems: [
      { name: 'Summary', path: '/manage-purchases/summary', icon: SummaryIcon },
      { name: 'Invoice', path: '/manage-purchases/invoice', icon: InvoiceIcon },
      {
        name: 'Settlement',
        path: '/manage-purchases/settlement',
        icon: CreditSettlementIcon,
      },
    ],
    roles: ['admin'],
  },
  {
    icon: CustomersIcon,
    name: 'Customers',
    subItems: [
      {
        name: 'Manage Customers',
        path: '/manage-customers',
        icon: CustomersIcon,
      },
      {
        name: 'Credit Settlement',
        path: '/manage-customers/credit-settlement',
        icon: CreditSettlementIcon,
      },
    ],
    roles: ['admin'],
  },
  {
    icon: SettingsIcon,
    name: 'Settings',
    subItems: [
      {
        name: 'Global Print Templates',
        path: '/super-admin/settings/print-config',
        icon: PrinterIcon,
      },
    ],
    roles: ['superadmin'],
  },
  {
    icon: SettingsIcon,
    name: 'Settings',
    subItems: [
      { name: 'Tables', path: '/settings/tables', icon: DiningTableIcon },
      { name: 'Registers', path: '/settings/registers', icon: RegisterIcon },
      {
        name: 'Loyality',
        path: '/settings/system-controls',
        icon: SystemControlsIcon,
      },
      { name: 'Delivery', path: '/settings/delivery', icon: DeliveryIcon },
      { name: 'Payroll', path: '/settings/payroll', icon: StaffIcon },
      { name: 'Print Settings', path: '/settings/printing', icon: PrinterIcon },
      {
        name: 'Restaurant Details',
        path: '/settings/restaurant-details',
        icon: RestaurantDetailsIcon,
      },
    ],
    roles: ['admin'],
  },
  {
    icon: DashboardIcon,
    name: 'Dashboard',
    path: '/cashier-dashboard',
    roles: ['cashier'],
  },
  {
    icon: PosIcon,
    name: 'Main Sales',
    subItems: [
      { name: 'Sales Summary', path: '/manage-sales', icon: SalesReportIcon },
      { name: 'New Bill', path: '/pos', icon: InvoiceIcon },
      { name: 'Public Orders', path: '/public-orders', icon: PendingIcon },
    ],
    roles: ['cashier'],
  },
  {
    icon: CustomersIcon,
    name: 'Customers',
    subItems: [
      {
        name: 'Manage Customers',
        path: '/manage-customers',
        icon: CustomersIcon,
      },
      {
        name: 'Credit Settlement',
        path: '/manage-customers/credit-settlement',
        icon: CreditSettlementIcon,
      },
    ],
    roles: ['cashier'],
  },
  {
    icon: PettyCashIcon,
    name: 'Petty Cash',
    path: '/manage-petty-cash',
    roles: ['cashier'],
  },
  {
    icon: NotesIcon,
    name: 'Notes',
    path: '/manage-cashier-notes',
    roles: ['cashier'],
  },
];
