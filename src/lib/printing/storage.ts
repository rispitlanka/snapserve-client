import { DEFAULT_PRINT_SETTINGS } from "./defaults";
import type { PrintTemplateType, RestaurantPrintSettings } from "./types";

export const PRINT_SETTINGS_STORAGE_KEY = "snapserve_print_settings";
const PRINT_TEMPLATE_STORAGE_PREFIX = "snapserve_template_";

const getPrintTemplateStorageKey = (type: PrintTemplateType): string => `${PRINT_TEMPLATE_STORAGE_PREFIX}${type}`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const mergePrintSettings = (stored: Partial<RestaurantPrintSettings>): RestaurantPrintSettings => ({
  ...DEFAULT_PRINT_SETTINGS,
  ...stored,
  general: { ...DEFAULT_PRINT_SETTINGS.general, ...(stored.general ?? {}) },
  receipt: {
    ...DEFAULT_PRINT_SETTINGS.receipt,
    ...(stored.receipt ?? {}),
    displayOptions: {
      ...DEFAULT_PRINT_SETTINGS.receipt.displayOptions,
      ...(stored.receipt?.displayOptions ?? {}),
    },
  },
  kot: { ...DEFAULT_PRINT_SETTINGS.kot, ...(stored.kot ?? {}) },
  printers: Array.isArray(stored.printers) ? stored.printers : DEFAULT_PRINT_SETTINGS.printers,
  routes: Array.isArray(stored.routes) ? stored.routes : DEFAULT_PRINT_SETTINGS.routes,
});

export const readPersistedPrintSettings = (): RestaurantPrintSettings => {
  try {
    const raw = globalThis.localStorage?.getItem(PRINT_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_PRINT_SETTINGS;

    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return DEFAULT_PRINT_SETTINGS;

    return mergePrintSettings(parsed as Partial<RestaurantPrintSettings>);
  } catch {
    return DEFAULT_PRINT_SETTINGS;
  }
};

export const getCachedPrintTemplate = (type: PrintTemplateType): string => {
  try {
    return globalThis.localStorage?.getItem(getPrintTemplateStorageKey(type)) ?? "";
  } catch {
    return "";
  }
};

export const cachePrintTemplate = (type: PrintTemplateType, templateHtml: string): void => {
  if (!templateHtml.trim()) return;

  try {
    globalThis.localStorage?.setItem(getPrintTemplateStorageKey(type), templateHtml);
  } catch {
    // Ignore storage failures; printing can still use the fetched template.
  }
};

export const cachePrintTemplates = (templates: Partial<Record<PrintTemplateType, string>>): void => {
  (Object.entries(templates) as Array<[PrintTemplateType, string | undefined]>).forEach(([type, templateHtml]) => {
    if (templateHtml) cachePrintTemplate(type, templateHtml);
  });
};

export const clearCachedPrintTemplates = (): void => {
  (['BILL', 'KOT'] as PrintTemplateType[]).forEach((type) => {
    try {
      globalThis.localStorage?.removeItem(getPrintTemplateStorageKey(type));
    } catch {
      // Ignore storage failures.
    }
  });
};