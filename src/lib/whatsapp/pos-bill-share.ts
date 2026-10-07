import { formatMoney } from '@/lib/format';

export type PosBillShareSnapshot = {
  billNumber: string;
  restaurantName: string;
  orderSummaryLines: string[];
  totalAmount: number;
  /** Database order id — used internally. */
  orderId: string;
  invoiceId?: string;
  restaurantId?: string;
  billLink?: string;
  customerPhone?: string;
};

const normalizePublicOrigin = (origin?: string): string => {
  const fromArg = origin?.trim();
  if (fromArg) {
    return /^https?:\/\//i.test(fromArg)
      ? fromArg.replace(/\/$/, '')
      : `https://${fromArg.replace(/\/$/, '')}`;
  }

  if (typeof window !== 'undefined' && window.location.origin) {
    return window.location.origin;
  }

  const envOrigin = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!envOrigin) return '';
  return /^https?:\/\//i.test(envOrigin)
    ? envOrigin.replace(/\/$/, '')
    : `https://${envOrigin.replace(/\/$/, '')}`;
};

/** Public customer bill page — no auth required. */
export const resolvePublicBillLink = (
  invoiceId?: string,
  restaurantId?: string,
  origin?: string,
): string | undefined => {
  const id = invoiceId?.trim();
  const restId = restaurantId?.trim();
  if (!id || !restId || id.startsWith('local-')) return undefined;

  const base = normalizePublicOrigin(origin);
  if (!base) return undefined;

  return `${base}/bill/${encodeURIComponent(id)}?restaurantId=${encodeURIComponent(restId)}`;
};

/** @deprecated Use resolvePublicBillLink */
export const resolvePosBillLink = resolvePublicBillLink;

const PLACEHOLDER_PHONES = new Set(['no mobile', 'n/a', 'na', '-', '—']);

/** Strip spaces, dashes, and plus; keep digits with country code. */
export const sanitizeWhatsAppPhone = (raw: string): string | null => {
  const trimmed = raw.trim();
  if (!trimmed || PLACEHOLDER_PHONES.has(trimmed.toLowerCase())) return null;

  let digits = trimmed.replace(/[\s\-+]/g, '').replace(/\D/g, '');
  if (!digits) return null;

  if (digits.length === 10 && digits.startsWith('0')) {
    digits = `94${digits.slice(1)}`;
  }

  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
};

export const buildPosBillWhatsAppMessage = (
  snapshot: PosBillShareSnapshot,
  options?: { origin?: string; includeBillLink?: boolean },
): string => {
  const includeBillLink = options?.includeBillLink !== false;
  const billLink = includeBillLink
    ? (resolvePublicBillLink(
        snapshot.invoiceId || snapshot.orderId,
        snapshot.restaurantId,
        options?.origin,
      ) ??
      snapshot.billLink?.trim() ??
      '')
    : '';

  const lines = [
    `Thank you for your purchase at ${snapshot.restaurantName}`,
    '',
    'Order summary:',
    ...snapshot.orderSummaryLines,
    '',
    `Total: LKR ${formatMoney(snapshot.totalAmount)}`,
  ];

  if (billLink) {
    lines.push('', `View your bill: ${billLink}`);
  }

  lines.push('', 'Thank you, come again.');

  return lines.join('\n');
};

export const buildWhatsAppShareUrl = (
  phone: string,
  message: string,
): string => {
  const cleanPhone = sanitizeWhatsAppPhone(phone);
  if (!cleanPhone) {
    throw new Error(
      'Enter a valid phone number with country code (e.g. 94771234567).',
    );
  }
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
};

export const openWhatsAppShare = (phone: string, message: string): void => {
  const url = buildWhatsAppShareUrl(phone, message);
  const opened = window.open(url, '_blank', 'noopener,noreferrer');
  if (!opened) {
    throw new Error(
      'Could not open WhatsApp. Allow pop-ups for this site and try again.',
    );
  }
};
