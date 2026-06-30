/**
 * Bill print settings types and constants.
 * Template rendering uses Handlebars (see engine.ts, render-bill.ts).
 */
import {
  DEFAULT_BILL_PRINT_SETTINGS,
  type BillPrintSettings,
} from '@/lib/print';
import { BILL_LOGO_SIZE_MAX, BILL_LOGO_SIZE_MIN } from '@/lib/print/defaults';

export type BillPrintConfiguration = BillPrintSettings;

export { BILL_LOGO_SIZE_MIN, BILL_LOGO_SIZE_MAX };

export const DEFAULT_BILL_CONFIG: BillPrintConfiguration = {
  ...DEFAULT_BILL_PRINT_SETTINGS,
};

/** Documented POS / template section tokens (Handlebars templates use settings flags instead). */
export const BILL_TEMPLATE_VARIABLES = [
  'LOGO',
  'STORE_INFO',
  'CUSTOMER_INFO',
  'ITEM_DETAILS',
  'TAX_BREAKDOWN',
  'TIMESTAMP',
  'CASHIER_NAME',
] as const;

export type BillTemplateVariable = (typeof BILL_TEMPLATE_VARIABLES)[number];
