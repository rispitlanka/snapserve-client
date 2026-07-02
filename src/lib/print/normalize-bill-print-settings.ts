import type { BillPrintSettings } from './contracts';
import { DEFAULT_BILL_PRINT_SETTINGS } from './defaults';

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const pickBool = (
  record: Record<string, unknown>,
  keys: string[],
  fallback: boolean,
): boolean => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'boolean') return value;
  }
  return fallback;
};

const pickNumber = (
  record: Record<string, unknown>,
  keys: string[],
  fallback: number,
): number => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (
      typeof value === 'string' &&
      value.trim() &&
      !Number.isNaN(Number(value))
    ) {
      return Number(value);
    }
  }
  return fallback;
};

const pickString = (
  record: Record<string, unknown>,
  keys: string[],
  fallback: string,
): string => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string') return value;
  }
  return fallback;
};

/** Merge API / cache payloads into a complete BillPrintSettings object. */
export const normalizeBillPrintSettings = (raw: unknown): BillPrintSettings => {
  const root = asRecord(raw);
  if (!root) return { ...DEFAULT_BILL_PRINT_SETTINGS };

  const defaults = DEFAULT_BILL_PRINT_SETTINGS;

  return {
    showLogo: pickBool(root, ['showLogo', 'show_logo'], defaults.showLogo),
    logoSize: pickNumber(root, ['logoSize', 'logo_size'], defaults.logoSize),
    billHeaderText: pickString(
      root,
      ['billHeaderText', 'bill_header_text'],
      defaults.billHeaderText,
    ),
    billFooterText: pickString(
      root,
      ['billFooterText', 'bill_footer_text'],
      defaults.billFooterText,
    ),
    showStoreInfo: pickBool(
      root,
      ['showStoreInfo', 'show_store_info'],
      defaults.showStoreInfo,
    ),
    showAddressLine1: pickBool(
      root,
      ['showAddressLine1', 'show_address_line1'],
      defaults.showAddressLine1,
    ),
    showAddressLine2: pickBool(
      root,
      ['showAddressLine2', 'show_address_line2'],
      defaults.showAddressLine2,
    ),
    showMobileNumber: pickBool(
      root,
      ['showMobileNumber', 'show_mobile_number'],
      defaults.showMobileNumber,
    ),
    showEmail: pickBool(root, ['showEmail', 'show_email'], defaults.showEmail),
    showCustomerInfo: pickBool(
      root,
      ['showCustomerInfo', 'show_customer_info'],
      defaults.showCustomerInfo,
    ),
    showItemDetails: pickBool(
      root,
      ['showItemDetails', 'show_item_details'],
      defaults.showItemDetails,
    ),
    showTaxBreakdown: pickBool(
      root,
      ['showTaxBreakdown', 'show_tax_breakdown'],
      defaults.showTaxBreakdown,
    ),
    showTimestamp: pickBool(
      root,
      ['showTimestamp', 'show_timestamp'],
      defaults.showTimestamp,
    ),
    showCashierName: pickBool(
      root,
      ['showCashierName', 'show_cashier_name'],
      defaults.showCashierName,
    ),
  };
};
