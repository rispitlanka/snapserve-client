import type { BillPrintSettings } from '@/lib/print';
import { formatPrintDateTime } from './format-print-datetime';

/** Sample order payload for admin preview only (POS supplies real data when printing). */
export const SAMPLE_BILL_PREVIEW_DATA = {
  invoiceNumber: 'INV-20260430-001',
  cashierName: 'Cashier 01',
  orderType: 'dine-in',
  tableName: 'T-04',
  tokenNumber: 'A16',
  createdAt: new Date().toISOString(),
  customerName: 'Walk-in Guest',
  items: [
    {
      id: '1',
      name: 'Chicken Kottu',
      quantity: 1,
      unitPrice: 1250,
      totalPrice: 1250,
      variantName: '',
      addons: [] as Array<{ name: string; quantity: number }>,
    },
    {
      id: '2',
      name: 'Lime Juice',
      quantity: 2,
      unitPrice: 450,
      totalPrice: 900,
      variantName: '',
      addons: [] as Array<{ name: string; quantity: number }>,
    },
  ],
  subtotal: 2150,
  discount: 100,
  tax: 205,
  serviceCharge: 205,
  extraCharge: 200,
  extraCharges: [
    { reason: 'Delivery Fee', amount: 150 },
    { reason: 'Packaging', amount: 50 },
  ] as Array<{ reason: string; amount: number }>,
  deliveryZoneName: '',
  deliveryCharge: 0,
  includeDeliveryChargeInSale: true,
  deliveryChargePayableSeparately: false,
  total: 2660,
  currency: 'LKR',
  payments: [{ method: 'CASH', methodLabel: 'Cash', amount: 2660 }],
  loyaltyEnabled: true,
  earnedPoints: 12,
  totalLoyaltyPoints: 340,
  showLoyaltyPoints: true,
} as const;

export type BillPreviewTransactionData = typeof SAMPLE_BILL_PREVIEW_DATA;

/** Super-admin global template preview only — restaurant flows use GET /restaurants/me. */
export const PREVIEW_LOGO_URL = '/images/logo/logo-icon.svg';

export type BillPreviewStoreInfo = {
  displayName?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  mobileNumber?: string;
  email?: string;
};

export const buildBillPreviewContext = (
  settings: BillPrintSettings,
  data: BillPreviewTransactionData,
  options?: { logoUrl?: string; store?: BillPreviewStoreInfo },
): Record<string, unknown> => {
  const logoUrl = options?.logoUrl ?? '';
  const store = options?.store ?? {};
  const createdAt = String(data.createdAt ?? '');
  return {
    ...settings,
    ...data,
    ...store,
    storeName: store.displayName ?? '',
    logoUrl,
    createdAtDisplay: createdAt ? formatPrintDateTime(createdAt) : '',
    headerText: settings.billHeaderText,
    footerText: settings.billFooterText,
    showTax: settings.showTaxBreakdown,
  };
};
