import type { BillPrintSettings } from '@/lib/print';
import type { BillPreviewStoreInfo } from '@/lib/print-templates/bill-preview-data';

export type PublicBillBranding = {
  logoUrl: string;
  store?: BillPreviewStoreInfo;
};

export type PublicBillRenderBundle = {
  order: Record<string, unknown>;
  template: string;
  settings: BillPrintSettings;
  branding: PublicBillBranding;
};

export type PublicBillViewResult =
  | { kind: 'html'; html: string }
  | { kind: 'render'; bundle: PublicBillRenderBundle };
