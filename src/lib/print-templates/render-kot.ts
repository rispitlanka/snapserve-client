import type { KotPrintSettings } from "@/lib/print";
import { kotSettingsToContext, mergePrintContext, renderPrintTemplate } from "./engine";

export const SAMPLE_KOT_PREVIEW_DATA = {
  invoiceNumber: "INV-20260430-001",
  tableName: "T-04",
  orderType: "DINEIN",
  tokenNumber: "A16",
  createdAt: new Date().toISOString(),
  cashierName: "Cashier 01",
  lines: [
    {
      orderLineId: "line-1",
      name: "Chicken Kottu",
      quantity: 1,
      variantName: "Regular",
      notes: "",
      addons: [{ name: "Extra egg", quantity: 1 }],
    },
    {
      orderLineId: "line-2",
      name: "Lime Juice",
      quantity: 2,
      variantName: "",
      notes: "Less ice",
      addons: [] as Array<{ name: string; quantity: number }>,
    },
  ],
} as const;

export type KotRenderData = typeof SAMPLE_KOT_PREVIEW_DATA | Record<string, unknown>;

export const renderKotHtml = (
  templateHtml: string,
  settings: KotPrintSettings,
  data: KotRenderData
): string => {
  const trimmed = templateHtml.trim();
  if (!trimmed) return "";

  const context = mergePrintContext(kotSettingsToContext(settings), data as Record<string, unknown>);

  try {
    return renderPrintTemplate(trimmed, context);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Template render failed.";
    throw new Error(`KOT template error: ${message}`);
  }
};

export const renderKotPreviewHtml = (
  templateHtml: string,
  settings: KotPrintSettings = {}
): string =>
  renderKotHtml(templateHtml, settings, {
    ...SAMPLE_KOT_PREVIEW_DATA,
    createdAt: new Date().toISOString(),
  });
