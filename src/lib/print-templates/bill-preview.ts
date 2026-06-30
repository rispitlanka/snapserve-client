import { renderBillPreviewHtml } from './render-bill';
import type { BillPrintConfiguration } from './bill-config';
import type { BillPreviewStoreInfo } from './bill-preview-data';

/**
 * Global templates often use src="{{logoUrl}}". In an iframe on /settings/printing
 * the browser may treat unresolved placeholders as relative URLs.
 */
export const sanitizePreviewPlaceholderUrls = (
  html: string,
  options: { logoUrl: string; showLogo: boolean },
): string => {
  const TRANSPARENT_PIXEL =
    'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const logoSrc =
    options.showLogo && options.logoUrl.trim()
      ? options.logoUrl.trim()
      : TRANSPARENT_PIXEL;

  let out = html
    .replace(/\bsrc\s*=\s*"\{\{[^"]+\}\}"/gi, `src="${logoSrc}"`)
    .replace(/\bsrc\s*=\s*'\{\{[^']+\}\}'/gi, `src="${logoSrc}"`)
    .replace(/\bsrc\s*=\s*\{\{[^}\s>]+\}\}/gi, `src="${logoSrc}"`)
    .replace(/\bhref\s*=\s*"\{\{[^"]+\}\}"/gi, 'href="#"')
    .replace(/\bhref\s*=\s*'\{\{[^']+\}\}'/gi, "href='#'");

  if (
    typeof window !== 'undefined' &&
    /<head[\s>]/i.test(out) &&
    !/<base\s/i.test(out)
  ) {
    const baseHref = `${window.location.origin}/`;
    out = out.replace(/<head([^>]*)>/i, `<head$1>\n<base href="${baseHref}">`);
  }

  return out;
};

/**
 * Builds iframe preview HTML via Handlebars (template + settings + sample data).
 */
export const buildBillPreviewHtml = (
  baseTemplate: string,
  config: BillPrintConfiguration,
  options?: { logoUrl?: string; store?: BillPreviewStoreInfo },
): string => {
  if (!baseTemplate.trim()) return '';

  const logoUrl = options?.logoUrl?.trim() ?? '';

  try {
    const html = renderBillPreviewHtml(baseTemplate, config, {
      logoUrl,
      store: options?.store,
    });
    if (!html.trim()) return '';
    return sanitizePreviewPlaceholderUrls(html, {
      logoUrl,
      showLogo: config.showLogo,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Preview render failed.';
    return `<!DOCTYPE html><html><body><p style="font-family:sans-serif;padding:16px;color:#b45309;">${message}</p></body></html>`;
  }
};

export {
  SAMPLE_BILL_PREVIEW_DATA,
  PREVIEW_LOGO_URL,
} from './bill-preview-data';
