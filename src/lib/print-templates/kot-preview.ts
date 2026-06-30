import type { KotPrintSettings } from '@/lib/print';
import { renderKotPreviewHtml } from './render-kot';

/**
 * Builds iframe preview HTML for KOT (global template + optional settings + sample data).
 */
export const buildKotPreviewHtml = (
  baseTemplate: string,
  settings: KotPrintSettings = {},
): string => {
  if (!baseTemplate.trim()) return '';

  try {
    const html = renderKotPreviewHtml(baseTemplate, settings);
    return html.trim();
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'KOT preview render failed.';
    return `<!DOCTYPE html><html><body><p style="font-family:sans-serif;padding:16px;color:#b45309;">${message}</p></body></html>`;
  }
};
