/**
 * One-way helpers to read settings from old restaurant HTML saves (pre–Phase 8).
 * Does not mutate HTML for new saves.
 */
import type { BillPrintSettings } from '@/lib/print';
import {
  DEFAULT_BILL_CONFIG,
  type BillPrintConfiguration,
} from './bill-config';

const CONFIG_META_NAME = 'snapserve-bill-config';

/** Strip DOM/meta artifacts from legacy customized HTML. */
export const normalizeLegacyBillHtml = (templateHtml: string): string => {
  let html = templateHtml.trim();

  html = html.replace(
    /<style\s+id="snapserve-bill-snippet-style">[\s\S]*?<\/style>\s*/gi,
    '',
  );
  html = html.replace(
    /<meta\s+name="snapserve-settings"[^>]*data-snapserve-settings="[^"]*"[^>]*>\s*/gi,
    '',
  );
  html = html.replace(
    /<div[^>]*data-snapserve-overlay=["']bill["'][^>]*>[\s\S]*?<script[^>]*>[\s\S]*?<\/script>\s*/gi,
    '',
  );
  html = html.replace(
    /<div[^>]*data-snapserve-overlay=["']bill["'][^>]*>[\s\S]*?<\/div>\s*/gi,
    '',
  );
  html = html.replace(
    new RegExp(`<meta\\s+name="${CONFIG_META_NAME}"[^>]*>\\s*`, 'gi'),
    '',
  );
  html = html.replace(
    /<style\s+id="snapserve-bill-config-style">[\s\S]*?<\/style>\s*/gi,
    '',
  );
  html = html.replace(/\sdata-bill-hidden="(?:true|false)"/gi, '');
  html = html.replace(/\sstyle="display:\s*none;?"/gi, '');

  return html.trim();
};

export const extractBillConfigFromLegacyHtml = (
  templateHtml: string,
): BillPrintConfiguration | null => {
  const match = templateHtml.match(
    new RegExp(
      `name="${CONFIG_META_NAME}"[^>]*content="((?:[^"\\\\]|\\\\.)*)"`,
      'i',
    ),
  );
  if (!match?.[1]) return null;

  try {
    const decoded = match[1].replace(/&quot;/g, '"');
    const parsed = JSON.parse(decoded) as Partial<BillPrintConfiguration>;
    return { ...DEFAULT_BILL_CONFIG, ...parsed };
  } catch {
    return null;
  }
};

/** Import settings + base template from a legacy per-restaurant HTML upload. */
export const migrateLegacyRestaurantBillHtml = (
  rawHtml: string,
): { baseTemplate: string; settings: BillPrintSettings } => {
  const settings = extractBillConfigFromLegacyHtml(rawHtml) ?? {
    ...DEFAULT_BILL_CONFIG,
  };
  const baseTemplate = normalizeLegacyBillHtml(rawHtml);

  const header = rawHtml.match(/id="header-text"[^>]*>([^<]*)</i);
  const footer = rawHtml.match(/id="footer-text"[^>]*>([^<]*)</i);
  if (header?.[1]?.trim()) {
    settings.billHeaderText = header[1].trim();
  }
  if (footer?.[1]?.trim()) {
    settings.billFooterText = footer[1].trim();
  }

  return { baseTemplate, settings };
};
