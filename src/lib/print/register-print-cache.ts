import type { BillPrintSettings } from './contracts';
import { DEFAULT_BILL_PRINT_SETTINGS } from './defaults';
import { saveLocalKotPrintTemplate } from '@/lib/print-templates/kot-template-storage';
import {
  parseRestaurantBrandingFromResponse,
  saveRestaurantBrandingCache,
} from '@/lib/print-templates/restaurant-branding-storage';
import { parseRestaurantPrintSettings } from './parse-response';

const CACHE_KEY_PREFIX = 'snapserve:registerPrintCache:v1:';

export type CachedPrintTemplate = {
  html: string;
  version?: number;
};

export type RegisterPrintCache = {
  restaurantId: string;
  registerId: string;
  cachedAt: string;
  bill: CachedPrintTemplate;
  kot: CachedPrintTemplate;
  billSettings: BillPrintSettings;
};

const storageKey = (restaurantId: string) =>
  `${CACHE_KEY_PREFIX}${restaurantId.trim() || 'unknown'}`;

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const readHtml = (value: unknown): string => {
  if (typeof value === 'string') return value.trim();
  const row = asRecord(value);
  if (!row) return '';
  const html =
    typeof row.html === 'string'
      ? row.html
      : typeof row.htmlContent === 'string'
        ? row.htmlContent
        : typeof row.template === 'string'
          ? row.template
          : typeof row.templateHtml === 'string'
            ? row.templateHtml
            : '';
  return html.trim();
};

const readVersion = (value: unknown): number | undefined => {
  const row = asRecord(value);
  if (!row) return undefined;
  const v = row.version ?? row.templateVersion;
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
};

const readBillSettings = (root: Record<string, unknown>): BillPrintSettings => {
  const print = asRecord(root.print ?? root.printTemplates ?? root.templates);
  const settingsRoot =
    asRecord(root.billSettings) ??
    asRecord(root.printSettings) ??
    asRecord(print?.billSettings) ??
    asRecord(print?.settings);

  if (settingsRoot && 'showLogo' in settingsRoot) {
    return {
      ...DEFAULT_BILL_PRINT_SETTINGS,
      ...(settingsRoot as Partial<BillPrintSettings>),
    };
  }

  const nested = parseRestaurantPrintSettings(
    {
      type: 'BILL',
      settings: settingsRoot ?? print?.billSettings ?? root.billSettings,
    },
    'BILL',
  );
  return nested?.settings ?? { ...DEFAULT_BILL_PRINT_SETTINGS };
};

/**
 * Extract BILL/KOT HTML (+ optional bill settings) from POST /auth/select-register body.
 */
export const parseRegisterPrintBundle = (
  raw: unknown,
  restaurantId: string,
  registerId: string,
): RegisterPrintCache | null => {
  const root = asRecord(raw) ?? {};
  const data = asRecord(root.data) ?? root;
  const print = asRecord(data.print ?? data.printTemplates ?? data.templates);

  const billRaw =
    data.bill ??
    data.BILL ??
    print?.bill ??
    print?.BILL ??
    data.billTemplate ??
    data.billHtml;
  const kotRaw =
    data.kot ??
    data.KOT ??
    print?.kot ??
    print?.KOT ??
    data.kotTemplate ??
    data.kotHtml;

  const billHtml = readHtml(billRaw);
  const kotHtml = readHtml(kotRaw);

  if (!billHtml && !kotHtml) return null;

  return {
    restaurantId: restaurantId.trim(),
    registerId: registerId.trim(),
    cachedAt: new Date().toISOString(),
    bill: {
      html: billHtml,
      version: readVersion(billRaw),
    },
    kot: {
      html: kotHtml,
      version: readVersion(kotRaw),
    },
    billSettings: readBillSettings(data),
  };
};

export const saveRegisterPrintCache = (cache: RegisterPrintCache): void => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(storageKey(cache.restaurantId), JSON.stringify(cache));
  } catch {
    /* quota */
  }
};

export const loadRegisterPrintCache = (
  restaurantId: string,
): RegisterPrintCache | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(storageKey(restaurantId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RegisterPrintCache>;
    if (!parsed || typeof parsed !== 'object') return null;
    const billHtml = parsed.bill?.html?.trim() ?? '';
    const kotHtml = parsed.kot?.html?.trim() ?? '';
    if (!billHtml && !kotHtml) return null;
    return {
      restaurantId: String(parsed.restaurantId ?? restaurantId).trim(),
      registerId: String(parsed.registerId ?? '').trim(),
      cachedAt: String(parsed.cachedAt ?? ''),
      bill: { html: billHtml, version: parsed.bill?.version },
      kot: { html: kotHtml, version: parsed.kot?.version },
      billSettings: {
        ...DEFAULT_BILL_PRINT_SETTINGS,
        ...(parsed.billSettings ?? {}),
      },
    };
  } catch {
    return null;
  }
};

export const clearRegisterPrintCache = (restaurantId?: string): void => {
  if (typeof window === 'undefined') return;
  try {
    if (restaurantId?.trim()) {
      localStorage.removeItem(storageKey(restaurantId));
      return;
    }
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(CACHE_KEY_PREFIX)) keysToRemove.push(key);
    }
    for (const key of keysToRemove) localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
};

/** Persist templates from select-register when present. Returns true if cache was updated. */
export const persistRegisterPrintCacheFromResponse = (
  raw: unknown,
  restaurantId: string,
  registerId: string,
): boolean => {
  const bundle = parseRegisterPrintBundle(raw, restaurantId, registerId);
  if (!bundle) return false;

  const existing = loadRegisterPrintCache(restaurantId);
  const merged: RegisterPrintCache = {
    restaurantId: bundle.restaurantId,
    registerId: bundle.registerId,
    cachedAt: bundle.cachedAt,
    bill: {
      html: bundle.bill.html || existing?.bill.html || '',
      version: bundle.bill.version ?? existing?.bill?.version,
    },
    kot: {
      html: bundle.kot.html || existing?.kot.html || '',
      version: bundle.kot.version ?? existing?.kot?.version,
    },
    billSettings: bundle.billSettings,
  };

  saveRegisterPrintCache(merged);
  if (merged.kot.html.trim()) {
    saveLocalKotPrintTemplate(restaurantId, merged.kot.html);
  }

  const branding = parseRestaurantBrandingFromResponse(raw, restaurantId);
  if (branding) {
    saveRestaurantBrandingCache(branding);
  }

  return true;
};

export const hasRegisterPrintCache = (restaurantId: string): boolean =>
  Boolean(loadRegisterPrintCache(restaurantId));
