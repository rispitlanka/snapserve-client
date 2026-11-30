import { AUTH_API_BASE_URL } from '@/lib/auth/constants';
import {
  DEFAULT_BILL_PRINT_SETTINGS,
  type BillPrintSettings,
} from '@/lib/print';
import { parseRestaurantPrintSettings } from '@/lib/print/parse-response';
import type { BillPreviewStoreInfo } from '@/lib/print-templates/bill-preview-data';
import type { PublicBillRenderBundle, PublicBillViewResult } from './types';

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const pickString = (
  record: Record<string, unknown>,
  keys: string[],
): string => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
};

const apiBaseUrl = (): string => {
  const raw = AUTH_API_BASE_URL.trim();
  if (!raw) return '';
  return /^https?:\/\//i.test(raw)
    ? raw.replace(/\/$/, '')
    : `https://${raw.replace(/\/$/, '')}`;
};

const readTemplateHtml = (value: unknown): string => {
  if (typeof value === 'string') return value.trim();
  const row = asRecord(value);
  if (!row) return '';
  return (
    pickString(row, ['html', 'htmlContent', 'template', 'templateHtml']) ||
    pickString(asRecord(row.bill) ?? {}, [
      'html',
      'htmlContent',
      'template',
      'templateHtml',
    ])
  );
};

const parseBranding = (raw: unknown): PublicBillRenderBundle['branding'] => {
  const source = asRecord(raw);
  if (!source) return { logoUrl: '' };

  const store: BillPreviewStoreInfo = {
    displayName: pickString(source, [
      'displayName',
      'display_name',
      'name',
      'restaurantName',
    ]),
    addressLine1: pickString(source, [
      'addressLine1',
      'address_line1',
      'address',
    ]),
    addressLine2: pickString(source, ['addressLine2', 'address_line2']),
    city: pickString(source, ['city']),
    mobileNumber: pickString(source, [
      'mobileNumber',
      'mobile_number',
      'phone',
      'contactNumber',
    ]),
    email: pickString(source, ['email']),
  };

  const hasStore = Object.values(store).some(Boolean);
  return {
    logoUrl: pickString(source, [
      'logoUrl',
      'logo_url',
      'logo',
      'image',
      'photo',
    ]),
    ...(hasStore ? { store } : {}),
  };
};

const parseSettings = (raw: unknown): BillPrintSettings => {
  const parsed = parseRestaurantPrintSettings(
    { type: 'BILL', settings: raw },
    'BILL',
  );
  return parsed?.settings ?? { ...DEFAULT_BILL_PRINT_SETTINGS };
};

const extractOrder = (
  body: Record<string, unknown>,
): Record<string, unknown> | null => {
  const candidates = [body.order, body.saleOrder, body.sale, body];

  for (const candidate of candidates) {
    const record = asRecord(candidate);
    if (!record) continue;
    const hasLines = [
      'orderLines',
      'lines',
      'orderLineItems',
      'lineItems',
      'items',
    ].some((key) => Array.isArray(record[key]));
    const hasTotals = [
      'netAmount',
      'net_amount',
      'total',
      'grandTotal',
      'billTotal',
    ].some((key) => record[key] !== undefined && record[key] !== null);
    if (
      hasLines ||
      hasTotals ||
      pickString(record, ['id', 'invoiceId', 'invoice_id'])
    ) {
      return record;
    }
  }

  return null;
};

const parseRenderBundle = (
  body: Record<string, unknown>,
): PublicBillRenderBundle | null => {
  const order = extractOrder(body);
  if (!order) return null;

  const print = asRecord(body.print);
  const template =
    readTemplateHtml(body.template) ||
    readTemplateHtml(body.billTemplate) ||
    readTemplateHtml(body.bill) ||
    readTemplateHtml(print?.bill) ||
    readTemplateHtml(asRecord(body.printSettings)?.settings);

  if (!template) return null;

  const settingsRoot =
    body.billSettings ??
    body.settings ??
    asRecord(body.print)?.billSettings ??
    asRecord(body.printSettings)?.settings;

  const restaurant =
    body.restaurant ??
    body.restaurantDetails ??
    print?.restaurant ??
    order.restaurant;

  return {
    order,
    template,
    settings: parseSettings(settingsRoot),
    branding: parseBranding(restaurant),
  };
};

const parsePublicBillResponse = (raw: unknown): PublicBillViewResult | null => {
  const root = asRecord(raw);
  if (!root) return null;

  const body = asRecord(root.data) ?? root;
  const html =
    pickString(body, ['html', 'htmlContent', 'billHtml']) ||
    pickString(asRecord(body.bill) ?? {}, ['html', 'htmlContent', 'billHtml']);

  if (html) {
    return { kind: 'html', html };
  }

  const bundle = parseRenderBundle(body);
  if (bundle) {
    return { kind: 'render', bundle };
  }

  return null;
};

export class PublicBillApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'PublicBillApiError';
    this.status = status;
  }
}

/**
 * Unauthenticated bill view — GET /public/orders/{invoiceId}/bill
 * Requires ?restaurantId=...&t=<signed share token>.
 */
export const fetchPublicBillView = async (
  orderId: string,
  restaurantId?: string,
  token?: string,
): Promise<PublicBillViewResult> => {
  const id = orderId.trim();
  if (!id) {
    throw new PublicBillApiError('Bill link is invalid.', 400);
  }

  const base = apiBaseUrl();
  if (!base) {
    throw new PublicBillApiError('API URL is not configured.', 500);
  }

  const params = new URLSearchParams();
  if (restaurantId?.trim()) params.set('restaurantId', restaurantId.trim());
  if (token?.trim()) params.set('t', token.trim());
  const qs = params.toString();
  const query = qs ? `?${qs}` : '';

  const response = await fetch(
    `${base}/public/orders/${encodeURIComponent(id)}/bill${query}`,
    {
      method: 'GET',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    },
  );

  const text = (await response.text()).trim();
  if (!response.ok) {
    let message = 'This bill is not available.';
    if (text) {
      try {
        const parsed = JSON.parse(text) as { message?: string; error?: string };
        message = parsed.message || parsed.error || message;
      } catch {
        message = text;
      }
    }
    throw new PublicBillApiError(message, response.status);
  }

  if (!text) {
    throw new PublicBillApiError('Empty bill response.', 502);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch {
    if (text.includes('<html') || text.includes('<!DOCTYPE')) {
      return { kind: 'html', html: text };
    }
    throw new PublicBillApiError('Invalid bill response.', 502);
  }

  const parsed = parsePublicBillResponse(raw);
  if (!parsed) {
    throw new PublicBillApiError('Bill data is incomplete.', 502);
  }

  return parsed;
};
