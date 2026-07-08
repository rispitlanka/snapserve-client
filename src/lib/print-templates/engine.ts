import Handlebars from 'handlebars';
import { formatCurrencyAmount } from '@/lib/format/currency';
import { humanizeCodeLabel } from '@/lib/format/displayLabel';
import type { BillPrintSettings, KotPrintSettings } from '@/lib/print';
import { formatPrintDateTime, formatPrintTime } from './format-print-datetime';

const templateCache = new Map<string, HandlebarsTemplateDelegate>();

let helpersRegistered = false;

const registerPrintHelpers = (): void => {
  if (helpersRegistered) return;
  helpersRegistered = true;

  Handlebars.registerHelper(
    'formatMoney',
    (value: unknown, currency?: unknown) => {
      const amount = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(amount)) {
        return typeof currency === 'string' && currency.trim()
          ? `0.00 ${currency.trim()}`
          : '0.00';
      }
      const formatted = formatCurrencyAmount(amount);
      return typeof currency === 'string' && currency.trim()
        ? `${formatted} ${currency.trim()}`
        : formatted;
    },
  );

  Handlebars.registerHelper('formatDate', (value: unknown) => {
    if (typeof value !== 'string' || !value.trim()) return '';
    return formatPrintDateTime(value);
  });

  Handlebars.registerHelper('formatTime', (value: unknown) => {
    if (typeof value !== 'string' || !value.trim()) return '';
    return formatPrintTime(value);
  });

  Handlebars.registerHelper('eq', (a: unknown, b: unknown) => a === b);

  Handlebars.registerHelper('formatLabel', (value: unknown) => {
    if (typeof value !== 'string' || !value.trim()) return '';
    return humanizeCodeLabel(value);
  });
};

const cacheKey = (source: string): string => {
  let hash = 0;
  for (let i = 0; i < source.length; i += 1) {
    hash = (hash << 5) - hash + source.charCodeAt(i);
    hash |= 0;
  }
  return `tpl-${hash}-${source.length}`;
};

export const compilePrintTemplate = (
  templateHtml: string,
): HandlebarsTemplateDelegate => {
  registerPrintHelpers();
  const trimmed = templateHtml.trim();
  if (!trimmed) {
    return () => '';
  }

  const key = cacheKey(trimmed);
  const cached = templateCache.get(key);
  if (cached) return cached;

  const compiled = Handlebars.compile(trimmed, {
    strict: false,
    noEscape: false,
  });
  templateCache.set(key, compiled);
  return compiled;
};

/** Shallow merge for Handlebars context (settings + transaction data). */
export const mergePrintContext = (
  ...parts: Array<Record<string, unknown> | null | undefined>
): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const part of parts) {
    if (!part) continue;
    Object.assign(out, part);
  }
  return out;
};

export const renderPrintTemplate = (
  templateHtml: string,
  context: Record<string, unknown>,
): string => {
  const compile = compilePrintTemplate(templateHtml);
  return compile(context);
};

export const billSettingsToContext = (
  settings: BillPrintSettings,
): Record<string, unknown> => ({
  ...settings,
  headerText: settings.billHeaderText,
  footerText: settings.billFooterText,
  showTax: settings.showTaxBreakdown,
});

export const kotSettingsToContext = (
  settings: KotPrintSettings,
): Record<string, unknown> => ({
  ...settings,
  showTableName: settings.showTableName ?? true,
  showOrderType: settings.showOrderType ?? true,
  showToken: settings.showToken ?? true,
  showTimestamp: settings.showTimestamp ?? true,
  copies: settings.copies ?? 1,
});

export const clearPrintTemplateCache = (): void => {
  templateCache.clear();
};
