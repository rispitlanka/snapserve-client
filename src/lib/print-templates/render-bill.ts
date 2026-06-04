import type { BillPrintSettings } from "@/lib/print";
import { renderPrintTemplate } from "./engine";
import {
  buildBillPreviewContext,
  PREVIEW_LOGO_URL,
  SAMPLE_BILL_PREVIEW_DATA,
  type BillPreviewStoreInfo,
  type BillPreviewTransactionData,
} from "./bill-preview-data";

export type BillRenderData = BillPreviewTransactionData | Record<string, unknown>;

export const renderBillHtml = (
  templateHtml: string,
  settings: BillPrintSettings,
  data: BillRenderData,
  options?: { logoUrl?: string; store?: BillPreviewStoreInfo }
): string => {
  const trimmed = templateHtml.trim();
  if (!trimmed) return "";

  const logoUrl = options?.logoUrl ?? PREVIEW_LOGO_URL;
  const context = buildBillPreviewContext(
    settings,
    data as BillPreviewTransactionData,
    { logoUrl, store: options?.store }
  );

  try {
    return renderPrintTemplate(trimmed, context);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Template render failed.";
    throw new Error(`BILL template error: ${message}`);
  }
};

/** Admin iframe preview with sample transaction data. */
export const renderBillPreviewHtml = (
  templateHtml: string,
  settings: BillPrintSettings,
  options?: { logoUrl?: string; store?: BillPreviewStoreInfo }
): string =>
  renderBillHtml(
    templateHtml,
    settings,
    { ...SAMPLE_BILL_PREVIEW_DATA, createdAt: new Date().toISOString() },
    options
  );
