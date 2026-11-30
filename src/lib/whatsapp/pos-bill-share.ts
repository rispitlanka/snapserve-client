import { formatMoney } from '@/lib/format';
import { fetchPublicBillLinkData } from '@/lib/sales/api';

export type PosBillShareSnapshot = {
  billNumber: string;
  restaurantName: string;
  orderSummaryLines: string[];
  totalAmount: number;
  /** Database order id — used internally. */
  orderId: string;
  invoiceId?: string;
  restaurantId?: string;
  /** Signed token from GET /orders/{id}/public-bill-link; no token, no link. */
  billToken?: string;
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

/**
 * Public customer bill page — no login, but the signed token is required.
 * Invoice ids are sequential, so a link without the token would let anyone
 * read other customers' bills by changing the number.
 */
export const resolvePublicBillLink = (
  invoiceId?: string,
  restaurantId?: string,
  origin?: string,
  token?: string,
): string | undefined => {
  const id = invoiceId?.trim();
  const restId = restaurantId?.trim();
  const t = token?.trim();
  if (!id || !restId || !t || id.startsWith('local-')) return undefined;

  const base = normalizePublicOrigin(origin);
  if (!base) return undefined;

  return `${base}/bill/${encodeURIComponent(id)}?restaurantId=${encodeURIComponent(restId)}&t=${encodeURIComponent(t)}`;
};

/**
 * Asks the backend for the bill's signed share data and returns the snapshot
 * with invoiceId, restaurantId, billToken and billLink filled in. If the
 * backend can't provide it, the snapshot comes back without a bill link and
 * the WhatsApp message is sent without one.
 */
export const attachPublicBillLink = async (
  accessToken: string,
  snapshot: PosBillShareSnapshot,
  origin?: string,
): Promise<PosBillShareSnapshot> => {
  const data = await fetchPublicBillLinkData(
    accessToken,
    snapshot.invoiceId || snapshot.orderId,
  );
  if (!data) return { ...snapshot, billToken: undefined, billLink: undefined };
  return {
    ...snapshot,
    invoiceId: data.invoiceId,
    restaurantId: data.restaurantId,
    billToken: data.token,
    billLink: resolvePublicBillLink(
      data.invoiceId,
      data.restaurantId,
      origin,
      data.token,
    ),
  };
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
        snapshot.billToken,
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
