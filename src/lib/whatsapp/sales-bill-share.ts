import { getAuthSession, getRestaurantDetails } from '@/lib/auth';
import {
  loadRestaurantBrandingCache,
  restaurantDetailsToBranding,
  saveRestaurantBrandingCache,
} from '@/lib/print-templates/restaurant-branding-storage';
import type { PosBillShareSnapshot } from './pos-bill-share';
import { resolvePublicBillLink } from './pos-bill-share';

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const pickString = (
  record: Record<string, unknown>,
  keys: string[],
  fallback = '',
): string => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return fallback;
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

const getOrderLineRecords = (
  order: Record<string, unknown>,
): Record<string, unknown>[] => {
  const roots = [
    order,
    asRecord(order.order),
    asRecord(order.data),
    asRecord(asRecord(order.data)?.order),
  ].filter((node): node is Record<string, unknown> => Boolean(node));
  const lines: Record<string, unknown>[] = [];
  for (const root of roots) {
    for (const key of [
      'orderLines',
      'lines',
      'orderLineItems',
      'lineItems',
      'items',
      'orderItems',
    ]) {
      const candidate = root[key];
      if (!Array.isArray(candidate)) continue;
      for (const row of candidate) {
        const parsed = asRecord(row);
        if (parsed) lines.push(parsed);
      }
      if (lines.length > 0) return lines;
    }
  }
  return lines;
};

const isDefaultVariantLabel = (variant: string): boolean => {
  const normalized = variant.trim().toLowerCase();
  return !normalized || normalized === 'regular' || normalized === 'default';
};

const formatOrderLineSummary = (
  row: Record<string, unknown>,
  index: number,
): string => {
  const quantity = Math.max(
    1,
    Math.floor(pickNumber(row, ['quantity', 'qty']) || 1),
  );
  const lineNet = pickNumber(row, [
    'netAmount',
    'net_amount',
    'total',
    'totalAmount',
    'totalPrice',
    'amount',
  ]);
  const unitPriceCandidate = pickNumber(row, [
    'price',
    'unitPrice',
    'unit_price',
    'sellingPrice',
    'rate',
  ]);
  const unitPrice =
    unitPriceCandidate > 0
      ? unitPriceCandidate
      : lineNet > 0
        ? lineNet / quantity
        : 0;
  const total = lineNet > 0 ? lineNet : unitPrice * quantity;
  const name =
    pickString(row, [
      'menuItemName',
      'itemName',
      'name',
      'productName',
      'title',
    ]) || `Item ${index + 1}`;
  const variant = pickString(row, ['variantName', 'variant_name']);
  const detail =
    variant && !isDefaultVariantLabel(variant) ? ` (${variant})` : '';
  return `${quantity}x ${name}${detail} - LKR ${total.toLocaleString(
    undefined,
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    },
  )}`;
};

export const resolveOrderCustomerPhone = (
  order: Record<string, unknown>,
): string => {
  const nestedOrder = asRecord(order.order);
  const customer = asRecord(order.customer) ?? asRecord(nestedOrder?.customer);

  const candidates = [
    pickString(order, [
      'customerMobile',
      'customer_mobile',
      'mobileNumber',
      'mobile_number',
      'phone',
    ]),
    customer
      ? pickString(customer, [
          'mobileNumber',
          'mobile',
          'phone',
          'contactNumber',
        ])
      : '',
  ];

  for (const phone of candidates) {
    if (phone && phone.toLowerCase() !== 'no mobile') return phone;
  }
  return '';
};

const pickRestaurantDisplayNameFromOrder = (
  order: Record<string, unknown>,
): string => {
  const roots = [
    order,
    asRecord(order.restaurant),
    asRecord(order.data),
    asRecord(asRecord(order.data)?.restaurant),
  ].filter((node): node is Record<string, unknown> => Boolean(node));

  for (const root of roots) {
    const name = pickString(root, [
      'displayName',
      'display_name',
      'restaurantName',
      'restaurant_name',
    ]);
    if (name) return name;
  }
  return '';
};

export const resolveRestaurantName = async (
  session: ReturnType<typeof getAuthSession>,
  order?: Record<string, unknown>,
): Promise<string> => {
  if (!session) return 'Our Restaurant';

  const fromOrder = order ? pickRestaurantDisplayNameFromOrder(order) : '';
  if (fromOrder) return fromOrder;

  const restaurantId = session.user.restaurantId?.trim() || '';
  if (restaurantId) {
    const cached =
      loadRestaurantBrandingCache(restaurantId)?.store?.displayName?.trim();
    if (cached) return cached;
  }

  try {
    const details = await getRestaurantDetails(session.accessToken);
    const displayName = details?.displayName?.trim();
    if (displayName) {
      if (restaurantId) {
        const branding = restaurantDetailsToBranding(restaurantId, details);
        if (branding) saveRestaurantBrandingCache(branding);
      }
      return displayName;
    }
  } catch {
    /* fall through */
  }

  return restaurantId || 'Our Restaurant';
};

export const buildSalesBillShareSnapshot = (args: {
  order: Record<string, unknown>;
  orderId: string;
  restaurantName: string;
  billNumber?: string;
  origin?: string;
  restaurantId?: string;
}): PosBillShareSnapshot => {
  const lines = getOrderLineRecords(args.order);
  const totalAmount =
    pickNumber(args.order, [
      'netAmount',
      'net_amount',
      'total',
      'grandTotal',
      'grand_total',
      'totalAmount',
    ]) ||
    lines.reduce((sum, row) => {
      const lineNet = pickNumber(row, [
        'netAmount',
        'net_amount',
        'total',
        'totalAmount',
        'totalPrice',
        'amount',
      ]);
      if (lineNet > 0) return sum + lineNet;
      const qty = Math.max(
        1,
        Math.floor(pickNumber(row, ['quantity', 'qty']) || 1),
      );
      const unit = pickNumber(row, ['price', 'unitPrice', 'unit_price']);
      return sum + unit * qty;
    }, 0);

  const invoiceId = pickString(args.order, ['invoiceId', 'invoice_id', 'id']);
  const billNumber =
    args.billNumber ??
    (invoiceId
      ? `ORD-${invoiceId.slice(0, 8)}`
      : `ORD-${args.orderId.slice(0, 8)}`);

  const restaurantId =
    args.restaurantId ||
    pickString(args.order, ['restaurantId', 'restaurant_id']);

  return {
    billNumber,
    restaurantName: args.restaurantName,
    orderSummaryLines: lines.map(formatOrderLineSummary),
    totalAmount,
    orderId: args.orderId.trim(),
    invoiceId,
    restaurantId,
    billLink: resolvePublicBillLink(
      invoiceId || args.orderId.trim(),
      restaurantId,
      args.origin,
    ),
    customerPhone: resolveOrderCustomerPhone(args.order),
  };
};
