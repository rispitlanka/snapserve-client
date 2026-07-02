import type { BillPrintSettings } from './contracts';

export const BILL_LOGO_SIZE_MIN = 50;
export const BILL_LOGO_SIZE_MAX = 300;

export const DEFAULT_BILL_PRINT_SETTINGS: BillPrintSettings = {
  showLogo: true,
  logoSize: 56,
  billHeaderText: 'Thank you for dining with us.',
  billFooterText: 'Visit us again soon.',
  showStoreInfo: true,
  showAddressLine1: true,
  showAddressLine2: true,
  showMobileNumber: true,
  showEmail: true,
  showCustomerInfo: true,
  showItemDetails: true,
  showTaxBreakdown: true,
  showTimestamp: true,
  showCashierName: true,
};
