import { renderBillHtmlFromBundle } from '@/components/cashier/pos/domain/pos.print';
import type { PublicBillRenderBundle, PublicBillViewResult } from './types';

export const resolvePublicBillHtml = (result: PublicBillViewResult): string => {
  if (result.kind === 'html') {
    return result.html.trim();
  }

  const { bundle } = result;
  return renderBillHtmlFromBundle(
    bundle.template,
    bundle.settings,
    bundle.order,
    bundle.branding,
  );
};

export type { PublicBillRenderBundle, PublicBillViewResult };
