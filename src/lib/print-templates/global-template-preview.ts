import { DEFAULT_BILL_PRINT_SETTINGS } from '@/lib/print/defaults';
import type { GlobalTemplateType } from './admin-api';
import { sanitizePreviewPlaceholderUrls } from './bill-preview';
import { PREVIEW_LOGO_URL } from './bill-preview-data';
import { renderBillPreviewHtml } from './render-bill';
import { renderKotPreviewHtml } from './render-kot';

export const templateUsesHandlebars = (html: string): boolean =>
  /\{\{/.test(html);

export type GlobalTemplatePreviewResult =
  | { mode: 'compiled'; html: string }
  | { mode: 'raw'; html: string }
  | { mode: 'error'; message: string };

/** Super-admin iframe preview: compile Handlebars with defaults, else show static HTML. */
export const buildGlobalTemplatePreviewHtml = (
  type: GlobalTemplateType,
  templateHtml: string,
): GlobalTemplatePreviewResult => {
  const trimmed = templateHtml.trim();
  if (!trimmed) {
    return { mode: 'error', message: 'Template is empty.' };
  }

  if (!templateUsesHandlebars(trimmed)) {
    return { mode: 'raw', html: trimmed };
  }

  try {
    if (type === 'BILL') {
      const compiled = renderBillPreviewHtml(
        trimmed,
        DEFAULT_BILL_PRINT_SETTINGS,
        {
          logoUrl: PREVIEW_LOGO_URL,
        },
      );
      if (!compiled.trim()) {
        return { mode: 'error', message: 'BILL template rendered empty HTML.' };
      }
      return {
        mode: 'compiled',
        html: sanitizePreviewPlaceholderUrls(compiled, {
          logoUrl: PREVIEW_LOGO_URL,
          showLogo: DEFAULT_BILL_PRINT_SETTINGS.showLogo,
        }),
      };
    }

    const compiled = renderKotPreviewHtml(trimmed);
    if (!compiled.trim()) {
      return { mode: 'error', message: 'KOT template rendered empty HTML.' };
    }
    return { mode: 'compiled', html: compiled };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Template preview failed.';
    return { mode: 'error', message };
  }
};
