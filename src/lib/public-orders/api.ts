import { AUTH_API_BASE_URL } from '@/lib/auth/constants';
import type {
  PublicOrder,
  PublicOrderLine,
  PublicOrderLineAddon,
} from './types';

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
    if (typeof value === 'number' && Number.isFinite(value))
      return String(value);
  }
  return '';
};

const pickNumber = (
  record: Record<string, unknown>,
  keys: string[],
): number => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return 0;
};

const apiBaseUrl = (): string => {
  const raw = AUTH_API_BASE_URL.trim();
  if (!raw) return '';
  return /^https?:\/\//i.test(raw)
    ? raw.replace(/\/$/, '')
    : `https://${raw.replace(/\/$/, '')}`;
};

const unwrapList = (raw: unknown): Record<string, unknown>[] => {
  if (Array.isArray(raw))
    return raw.filter((row): row is Record<string, unknown> =>
      Boolean(asRecord(row)),
    );
  const root = asRecord(raw);
  if (!root) return [];
  const candidates = [root.data, root.orders, root.items, root.results];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return candidate.filter((row): row is Record<string, unknown> =>
        Boolean(asRecord(row)),
      );
    }
  }
  return [];
};

const mapAddon = (raw: unknown): PublicOrderLineAddon | null => {
  const row = asRecord(raw);
  if (!row) return null;
  const id = pickString(row, ['id', 'addonId', 'menuItemId']);
  if (!id) return null;
  return {
    id,
    name: pickString(row, ['name', 'addonName', 'menuItemName']) || 'Addon',
    price: pickNumber(row, ['price', 'unitPrice', 'amount']),
  };
};

const mapLine = (
  raw: unknown,
  publicOrderId: string,
): PublicOrderLine | null => {
  const row = asRecord(raw);
  if (!row) return null;
  const id = pickString(row, ['id', 'lineId']);
  const menuItemId = pickString(row, ['menuItemId', 'menu_item_id', 'itemId']);
  if (!id || !menuItemId) return null;

  const addonsRaw = row.addons;
  const addons = Array.isArray(addonsRaw)
    ? addonsRaw
        .map(mapAddon)
        .filter((addon): addon is PublicOrderLineAddon => Boolean(addon))
    : [];

  return {
    id,
    publicOrderId,
    menuItemId,
    menuItemName:
      pickString(row, ['menuItemName', 'itemName', 'name']) || 'Item',
    variantId: pickString(row, ['variantId', 'variant_id']),
    variantName: pickString(row, ['variantName', 'variant_name']),
    unitPrice: pickNumber(row, ['unitPrice', 'unit_price', 'price']),
    quantity: Math.max(
      1,
      Math.floor(pickNumber(row, ['quantity', 'qty']) || 1),
    ),
    addons,
  };
};

const mapPublicOrder = (raw: unknown): PublicOrder | null => {
  const row = asRecord(raw);
  if (!row) return null;
  const id = pickString(row, ['id', 'publicOrderId', 'orderId']);
  if (!id) return null;

  const linesRaw = row.lines ?? row.orderLines ?? row.items;
  const lines = Array.isArray(linesRaw)
    ? linesRaw
        .map((line) => mapLine(line, id))
        .filter((line): line is PublicOrderLine => Boolean(line))
    : [];

  return {
    id,
    restaurantId: pickString(row, ['restaurantId', 'restaurant_id']),
    saleType: pickString(row, ['saleType', 'sale_type', 'orderType']),
    customerName: pickString(row, ['customerName', 'customer_name', 'name']),
    customerMobile: pickString(row, [
      'customerMobile',
      'customer_mobile',
      'mobileNumber',
      'mobile',
    ]),
    deliveryAddress:
      pickString(row, ['deliveryAddress', 'delivery_address', 'address']) ||
      null,
    status: pickString(row, ['status']) || 'PENDING',
    totalAmount: pickNumber(row, ['totalAmount', 'total_amount', 'total']),
    remarks: pickString(row, ['remarks', 'notes', 'remark']) || null,
    createdAt: pickString(row, ['createdAt', 'created_at']),
    updatedAt: pickString(row, ['updatedAt', 'updated_at']),
    lines,
  };
};

export const fetchPublicPendingOrders = async (
  accessToken: string,
): Promise<PublicOrder[]> => {
  const base = apiBaseUrl();
  if (!base) throw new Error('API URL is not configured.');

  const response = await fetch(`${base}/orders/public-pending`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'omit',
    cache: 'no-store',
  });

  const text = (await response.text()).trim();
  if (!response.ok) {
    let message = `Failed to load public orders (${response.status})`;
    if (text) {
      try {
        const parsed = JSON.parse(text) as { message?: string; error?: string };
        message = parsed.message || parsed.error || message;
      } catch {
        message = text;
      }
    }
    throw new Error(message);
  }

  if (!text) return [];
  const raw = JSON.parse(text) as unknown;
  return unwrapList(raw)
    .map(mapPublicOrder)
    .filter((order): order is PublicOrder => Boolean(order));
};

export const declinePublicOrder = async (
  accessToken: string,
  orderId: string,
): Promise<void> => {
  const base = apiBaseUrl();
  if (!base) throw new Error('API URL is not configured.');

  const response = await fetch(
    `${base}/orders/public/${encodeURIComponent(orderId)}/decline`,
    {
      method: 'PATCH',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      credentials: 'omit',
    },
  );

  if (!response.ok) {
    const text = (await response.text()).trim();
    let message = `Failed to decline public order (${response.status})`;
    if (text) {
      try {
        const parsed = JSON.parse(text) as { message?: string; error?: string };
        message = parsed.message || parsed.error || message;
      } catch {
        message = text;
      }
    }
    throw new Error(message);
  }
};
