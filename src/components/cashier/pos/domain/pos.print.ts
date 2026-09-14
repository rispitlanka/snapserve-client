import { formatPaymentMethodCode } from '@/lib/format/displayLabel';
import { isDefaultVariantName } from '@/lib/menu/constants';
import { getAuthSession, getRestaurantDetails } from '@/lib/auth';
import type { BillPrintSettings, KotPrintSettings } from '@/lib/print';
import { buildBillLoyaltyContext } from '@/lib/loyalty/compute-loyalty-points';
import { loadRestaurantPosSettingsCache } from '@/lib/restaurant/restaurant-pos-settings-storage';
import { sanitizePreviewPlaceholderUrls } from '@/lib/print-templates/bill-preview';
import type { BillPreviewStoreInfo } from '@/lib/print-templates/bill-preview-data';
import {
  buildKotPreviewContext,
  type KotPreviewContextOptions,
} from '@/lib/print-templates/kot-preview-data';
import { loadBillPrintConfig } from '@/lib/print-templates/load-bill-print-config';
import { loadKotPrintTemplate } from '@/lib/print-templates/load-kot-print-template';
import { renderBillHtml } from '@/lib/print-templates/render-bill';
import { renderKotHtml } from '@/lib/print-templates/render-kot';
import {
  billPreviewBrandingFromRestaurant,
  loadRestaurantBrandingCache,
  restaurantDetailsToBranding,
  saveRestaurantBrandingCache,
} from '@/lib/print-templates/restaurant-branding-storage';
import { loadRegisterPrintCache } from '@/lib/print/register-print-cache';
import { pickMenuItemIdFromOrderLine } from '@/lib/print/order-line';
import { computeOrderItemNetTotal } from '../state/pos.selectors';
import type { POSDerived, POSState } from '../state/pos.types';
import { orderTypeLabel } from '../state/pos.types';
import type { OrderItem } from '../types';

let cachedBillTemplate: string | null = null;
let cachedBillSettings: BillPrintSettings | null = null;
let cachedBillBranding: {
  logoUrl: string;
  store?: BillPreviewStoreInfo;
} | null = null;
let cachedKotTemplate: string | null = null;

const loadPosBillBranding = async (
  accessToken: string,
): Promise<{ logoUrl: string; store?: BillPreviewStoreInfo }> => {
  if (cachedBillBranding) return cachedBillBranding;

  const restaurantId = getAuthSession()?.user.restaurantId?.trim() ?? '';

  try {
    const restaurant = await getRestaurantDetails(accessToken);
    if (restaurantId) {
      const branding = restaurantDetailsToBranding(restaurantId, restaurant);
      if (branding) {
        saveRestaurantBrandingCache(branding);
      }
    }
    cachedBillBranding = billPreviewBrandingFromRestaurant(restaurant);
    return cachedBillBranding;
  } catch {
    const cached = restaurantId
      ? loadRestaurantBrandingCache(restaurantId)
      : null;
    if (cached) {
      cachedBillBranding = {
        logoUrl: cached.logoUrl?.trim() ?? '',
        store: cached.store,
      };
      return cachedBillBranding;
    }
    cachedBillBranding = { logoUrl: '' };
    return cachedBillBranding;
  }
};

const loadRegisterCachedKotTemplate = (): string | null => {
  const restaurantId = getAuthSession()?.user.restaurantId?.trim();
  if (!restaurantId) return null;
  const registerCache = loadRegisterPrintCache(restaurantId);
  const template = registerCache?.kot.html.trim() ?? '';
  return template || null;
};

export const loadPosBillPrintResources = async (
  accessToken: string,
): Promise<{ template: string; settings: BillPrintSettings }> => {
  if (cachedBillTemplate && cachedBillSettings) {
    return { template: cachedBillTemplate, settings: cachedBillSettings };
  }

  // Always load settings from GET /restaurants/me/print-settings/BILL.
  // Register cache may hold stale billSettings from select-register.
  const loaded = await loadBillPrintConfig(accessToken);
  cachedBillTemplate = loaded.baseTemplate;
  cachedBillSettings = loaded.settings;
  return { template: loaded.baseTemplate, settings: loaded.settings };
};

export const loadPosKotPrintResources = async (
  accessToken: string,
): Promise<{ template: string; settings: KotPrintSettings }> => {
  if (cachedKotTemplate) {
    return { template: cachedKotTemplate, settings: {} };
  }

  const fromRegister = loadRegisterCachedKotTemplate();
  if (fromRegister) {
    cachedKotTemplate = fromRegister;
    return { template: fromRegister, settings: {} };
  }

  const loadedTemplate = await loadKotPrintTemplate(accessToken);
  cachedKotTemplate = loadedTemplate.baseTemplate;
  return { template: loadedTemplate.baseTemplate, settings: {} };
};

export const clearPosBillPrintCache = (): void => {
  cachedBillTemplate = null;
  cachedBillSettings = null;
  cachedBillBranding = null;
};

export const clearPosKotPrintCache = (): void => {
  cachedKotTemplate = null;
};

export const clearPosPrintCache = (): void => {
  clearPosBillPrintCache();
  clearPosKotPrintCache();
};

export type PosBillPaymentLine = {
  method: string;
  methodLabel: string;
  amount: number;
};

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

const resolveOrderTypeLabel = (order: Record<string, unknown>): string => {
  const raw = pickString(order, [
    'saleType',
    'orderType',
    'type',
  ]).toUpperCase();
  if (raw.includes('DINE')) return 'dine-in';
  if (raw.includes('DELIVERY') || raw.includes('ONLINE')) return 'delivery';
  if (raw.includes('TAKE')) return 'takeaway';
  return raw ? raw.toLowerCase() : 'dine-in';
};

const resolveTableName = (order: Record<string, unknown>): string => {
  const table = asRecord(order.table);
  if (table) {
    return pickString(table, [
      'name',
      'tableName',
      'table_name',
      'number',
      'label',
    ]);
  }
  return pickString(order, [
    'tableName',
    'table_name',
    'tableNumber',
    'table_number',
  ]);
};

const resolveOrderPayments = (
  order: Record<string, unknown>,
): PosBillPaymentLine[] => {
  const payments = order.payments;
  if (!Array.isArray(payments)) return [];

  return payments
    .map((payment) => {
      const record = asRecord(payment);
      if (!record) return null;
      const method = pickString(record, [
        'method',
        'type',
        'paymentMethod',
        'payment_method',
      ]);
      const amount = pickNumber(record, [
        'amount',
        'paidAmount',
        'paid_amount',
      ]);
      if (!method || amount <= 0) return null;
      return { method, methodLabel: formatPaymentMethodCode(method), amount };
    })
    .filter((payment): payment is PosBillPaymentLine => Boolean(payment));
};

const resolveOrderAddons = (row: Record<string, unknown>) => {
  const raw = row.addons ?? row.addOns ?? row.itemAddons;
  if (!Array.isArray(raw))
    return [] as Array<{ name: string; quantity: number }>;

  return raw
    .map((addon) => {
      const record = asRecord(addon);
      if (!record) return null;
      const nested = asRecord(record.addon);
      const name =
        pickString(record, ['name', 'addonName', 'title']) ||
        pickString(nested ?? {}, ['name', 'addonName', 'title']);
      if (!name) return null;
      const quantity = Math.max(
        1,
        Math.floor(pickNumber(record, ['quantity', 'qty']) || 1),
      );
      return { name, quantity };
    })
    .filter((addon): addon is { name: string; quantity: number } =>
      Boolean(addon),
    );
};

const getOrderExtraCharges = (
  order: Record<string, unknown>,
): Array<{ reason: string; amount: number }> => {
  const roots = [
    order,
    asRecord(order.order),
    asRecord(order.data),
    asRecord(asRecord(order.data)?.order),
  ].filter((node): node is Record<string, unknown> => Boolean(node));
  for (const root of roots) {
    const candidate = root.extraCharges ?? root.extra_charges;
    if (Array.isArray(candidate)) {
      return candidate.map((ec) => {
        const rec = asRecord(ec);
        return {
          reason:
            pickString(rec ?? {}, ['reason', 'name', 'description']) ||
            'Extra Charge',
          amount: pickNumber(rec ?? {}, ['amount', 'value']),
        };
      });
    }
  }
  return [];
};

const resolveOrderCustomerId = (order: Record<string, unknown>): string => {
  const customer = asRecord(order.customer);
  if (customer) {
    return pickString(customer, ['id', 'customerId', 'customer_id']);
  }
  return pickString(order, ['customerId', 'customer_id']);
};

const resolveOrderCustomerLoyaltyPoints = (
  order: Record<string, unknown>,
): number => {
  const customer = asRecord(order.customer);
  const fromCustomer = customer
    ? pickNumber(customer, [
        'loyaltyPoints',
        'pointsBalance',
        'loyalty_points',
        'points',
      ])
    : 0;
  if (fromCustomer > 0) return fromCustomer;
  return pickNumber(order, [
    'loyaltyPoints',
    'pointsBalance',
    'loyalty_points',
    'customerLoyaltyPoints',
  ]);
};

const resolveLoyaltySettings = (
  order?: Record<string, unknown>,
): {
  loyaltyEnabled: boolean;
  loyaltyMargin: number;
  loyaltyPercentage: number;
} => {
  const restaurantId = getAuthSession()?.user.restaurantId?.trim() ?? '';
  const cached = restaurantId
    ? loadRestaurantPosSettingsCache(restaurantId)
    : null;
  if (cached) {
    return {
      loyaltyEnabled: cached.loyaltyEnabled,
      loyaltyMargin: cached.loyaltyMargin,
      loyaltyPercentage: cached.loyaltyPercentage,
    };
  }

  const orderRecord = order ?? {};
  return {
    loyaltyEnabled: Boolean(
      orderRecord.loyaltyEnabled ?? orderRecord.loyalty_enabled,
    ),
    loyaltyMargin: pickNumber(orderRecord, [
      'loyaltyMargin',
      'loyalty_margin',
      'margin',
    ]),
    loyaltyPercentage: pickNumber(orderRecord, [
      'loyaltyPercentage',
      'loyalty_percentage',
      'percentage',
    ]),
  };
};

const resolveBillLoyaltyFields = (
  order: Record<string, unknown>,
  orderTotal: number,
  customerId?: string,
  customerLoyaltyPoints?: number,
) => {
  const earnedOverride = pickNumber(order, [
    'loyaltyPointsEarned',
    'earnedPoints',
    'earnedLoyaltyPoints',
    'loyalty_earned',
  ]);
  const totalOverride = pickNumber(order, [
    'totalLoyaltyPoints',
    'loyaltyPointsBalance',
    'customerLoyaltyPoints',
  ]);

  return buildBillLoyaltyContext({
    settings: resolveLoyaltySettings(order),
    orderTotal,
    customerId:
      customerId ||
      resolveOrderCustomerId(order) ||
      pickString(order, ['customerId', 'customer_id']),
    customerLoyaltyPoints:
      customerLoyaltyPoints ?? resolveOrderCustomerLoyaltyPoints(order),
    ...(earnedOverride > 0 ? { earnedPointsOverride: earnedOverride } : {}),
    ...(totalOverride > 0 ? { totalLoyaltyPointsOverride: totalOverride } : {}),
  });
};

export const buildBillDataFromOrder = (
  order: Record<string, unknown>,
  options?: {
    invoiceNumber?: string;
    cashierName?: string;
    logoUrl?: string;
    payments?: PosBillPaymentLine[];
  },
) => {
  const lines = getOrderLineRecords(order);
  const items = lines.map((row, index) => {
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

    return {
      id: pickMenuItemIdFromOrderLine(row) || `line-${index + 1}`,
      name:
        pickString(row, [
          'menuItemName',
          'itemName',
          'name',
          'productName',
          'title',
        ]) || `Item ${index + 1}`,
      quantity,
      unitPrice,
      totalPrice: lineNet > 0 ? lineNet : unitPrice * quantity,
      variantName: (() => {
        const vn = pickString(row, ['variantName', 'variant_name']);
        return vn && !isDefaultVariantName(vn) ? vn : '';
      })(),
      addons: resolveOrderAddons(row),
    };
  });

  const itemsSubtotal = items.reduce((sum, item) => sum + item.totalPrice, 0);
  const subtotal =
    pickNumber(order, [
      'billTotal',
      'subtotal',
      'totalAmount',
      'total_amount',
    ]) || itemsSubtotal;
  const discount = pickNumber(order, [
    'discount',
    'billDiscountValue',
    'billDiscount',
    'bill_discount',
  ]);
  const tax = pickNumber(order, ['vatAmount', 'vat_amount', 'vat', 'tax']);
  const serviceCharge = pickNumber(order, [
    'serviceCharge',
    'serviceChargeAmount',
    'service_charge_amount',
    'service_charge',
  ]);
  const extraCharge = pickNumber(order, [
    'extraCharge',
    'extraChargeAmount',
    'extra_charge_amount',
    'extra_charge',
  ]);
  const extraCharges = getOrderExtraCharges(order);
  const deliveryZoneName = pickString(order, [
    'deliveryZoneName',
    'delivery_zone_name',
  ]);
  const deliveryCharge = pickNumber(order, [
    'deliveryChargeAmount',
    'delivery_charge_amount',
    'deliveryCharge',
    'delivery_charge',
  ]);
  const includeDeliveryChargeInSale =
    order.includeDeliveryChargeInSale === false ||
    order.include_delivery_charge_in_sale === false
      ? false
      : true;
  const deliveryChargePayableSeparately =
    resolveOrderTypeLabel(order).toLowerCase().includes('delivery') &&
    !includeDeliveryChargeInSale &&
    deliveryCharge > 0;
  const total =
    pickNumber(order, [
      'netAmount',
      'net_amount',
      'total',
      'grandTotal',
      'grand_total',
    ]) || Math.max(0, subtotal - discount + tax + serviceCharge + extraCharge);

  const invoiceFromOrder = pickString(order, ['invoiceId', 'invoice_id', 'id']);
  const createdAt =
    pickString(order, [
      'createdAt',
      'created_at',
      'invoiceDate',
      'invoice_date',
      'orderDate',
      'order_date',
    ]) || new Date().toISOString();

  const loyalty = resolveBillLoyaltyFields(order, total);

  return {
    invoiceNumber:
      options?.invoiceNumber ?? invoiceFromOrder ?? `ORD-${Date.now()}`,
    cashierName: options?.cashierName ?? 'Cashier',
    orderType: resolveOrderTypeLabel(order),
    tableName: resolveTableName(order),
    tokenNumber: pickString(order, ['tokenNumber', 'token_number']),
    createdAt,
    customerName:
      pickString(order, [
        'customerName',
        'customer_name',
        'customerFullName',
        'customer_full_name',
      ]) || 'Walk-in Guest',
    items,
    subtotal,
    discount,
    tax,
    serviceCharge,
    extraCharge,
    extraCharges,
    deliveryZoneName,
    deliveryCharge,
    includeDeliveryChargeInSale,
    deliveryChargePayableSeparately,
    total,
    currency: 'LKR',
    payments: options?.payments ?? resolveOrderPayments(order),
    logoUrl: options?.logoUrl ?? '',
    ...loyalty,
  };
};

export const buildBillDataFromPos = (
  state: POSState,
  derived: POSDerived,
  options?: {
    invoiceNumber?: string;
    cashierName?: string;
    logoUrl?: string;
    payments?: PosBillPaymentLine[];
  },
) => {
  const loyalty = buildBillLoyaltyContext({
    settings: {
      loyaltyEnabled: state.loyaltyEnabled,
      loyaltyMargin: state.loyaltyMargin,
      loyaltyPercentage: state.loyaltyPercentage,
    },
    orderTotal: derived.total,
    customerId: state.selectedCustomer?.id,
    customerLoyaltyPoints: state.selectedCustomer?.loyaltyPoints,
  });

  return {
    invoiceNumber: options?.invoiceNumber ?? `POS-${Date.now()}`,
    cashierName: options?.cashierName ?? 'Cashier',
    orderType: orderTypeLabel[state.orderType].toLowerCase(),
    tableName: derived.selectedTableName || '',
    tokenNumber: '',
    createdAt: new Date().toISOString(),
    customerName:
      (state.selectedCustomer?.name ?? state.deliveryCustomerName.trim()) ||
      'Walk-in Guest',
    items: state.orderItems.map((item) => ({
      id: item.menuItemId,
      name: item.name,
      quantity: item.quantity,
      unitPrice: item.price,
      totalPrice: computeOrderItemNetTotal(item),
      variantName:
        item.variantName && !isDefaultVariantName(item.variantName)
          ? item.variantName
          : '',
      addons: (item.addons ?? []).map((a) => ({ name: a.name, quantity: 1 })),
    })),
    subtotal: derived.subtotal,
    discount: derived.discountAmount,
    tax: derived.vatAmount,
    serviceCharge: derived.serviceChargeAmount,
    extraCharge: derived.extraChargesAmount,
    extraCharges: state.extraCharges.map((ec) => ({
      reason: ec.reason,
      amount: ec.amount,
    })),
    deliveryZoneName:
      state.orderType === 'DELIVERY' ? state.deliveryZoneName.trim() : '',
    deliveryCharge:
      state.orderType === 'DELIVERY' ? derived.deliveryChargeAmount : 0,
    includeDeliveryChargeInSale:
      state.orderType === 'DELIVERY'
        ? derived.includeDeliveryChargeInSale
        : false,
    deliveryChargePayableSeparately:
      state.orderType === 'DELIVERY' &&
      !derived.includeDeliveryChargeInSale &&
      derived.deliveryChargeAmount > 0,
    total: derived.total,
    currency: 'LKR',
    payments: options?.payments ?? [],
    logoUrl: options?.logoUrl ?? '',
    ...loyalty,
  };
};

export const buildKotDataFromPos = (
  state: POSState,
  derived: POSDerived,
  lines: OrderItem[],
  options?: KotPreviewContextOptions,
) => buildKotPreviewContext(state, derived, lines, options);

export const renderPosBillHtml = async (
  accessToken: string,
  state: POSState,
  derived: POSDerived,
  options?: {
    logoUrl?: string;
    cashierName?: string;
    invoiceNumber?: string;
    payments?: PosBillPaymentLine[];
  },
): Promise<string> => {
  const { template, settings } = await loadPosBillPrintResources(accessToken);
  if (!template.trim()) {
    throw new Error('BILL template is not configured.');
  }

  const branding = await loadPosBillBranding(accessToken);
  const logoUrl = options?.logoUrl ?? branding.logoUrl;
  const store = branding.store;
  const data = buildBillDataFromPos(state, derived, { ...options, logoUrl });

  const html = renderBillHtml(template, settings, data, {
    logoUrl,
    store,
  });
  return sanitizePreviewPlaceholderUrls(html, {
    logoUrl,
    showLogo: settings.showLogo,
  });
};

export const renderBillHtmlFromBundle = (
  template: string,
  settings: BillPrintSettings,
  order: Record<string, unknown>,
  branding: { logoUrl: string; store?: BillPreviewStoreInfo },
  options?: {
    cashierName?: string;
    invoiceNumber?: string;
    payments?: PosBillPaymentLine[];
  },
): string => {
  if (!template.trim()) {
    throw new Error('BILL template is not configured.');
  }

  const logoUrl = branding.logoUrl;
  const invoiceFromOrder = pickString(order, ['invoiceId', 'invoice_id', 'id']);
  const data = buildBillDataFromOrder(order, {
    ...options,
    logoUrl,
    invoiceNumber:
      options?.invoiceNumber ??
      (invoiceFromOrder ? `ORD-${invoiceFromOrder.slice(0, 8)}` : undefined),
    cashierName:
      options?.cashierName ??
      (pickString(order, ['cashierName', 'servedBy', 'createdBy']) ||
        'Cashier'),
  });

  const html = renderBillHtml(template, settings, data, {
    logoUrl,
    store: branding.store,
  });
  return sanitizePreviewPlaceholderUrls(html, {
    logoUrl,
    showLogo: settings.showLogo,
  });
};

export const renderOrderBillHtml = async (
  accessToken: string,
  order: Record<string, unknown>,
  options?: {
    logoUrl?: string;
    cashierName?: string;
    invoiceNumber?: string;
    payments?: PosBillPaymentLine[];
  },
): Promise<string> => {
  const { template, settings } = await loadPosBillPrintResources(accessToken);
  if (!template.trim()) {
    throw new Error('BILL template is not configured.');
  }

  const branding = await loadPosBillBranding(accessToken);
  const logoUrl = options?.logoUrl ?? branding.logoUrl;
  const store = branding.store;
  const data = buildBillDataFromOrder(order, { ...options, logoUrl });

  const html = renderBillHtml(template, settings, data, {
    logoUrl,
    store,
  });
  return sanitizePreviewPlaceholderUrls(html, {
    logoUrl,
    showLogo: settings.showLogo,
  });
};

export const renderPosKotHtmlClient = async (
  accessToken: string,
  state: POSState,
  derived: POSDerived,
  lines: OrderItem[],
  options?: KotPreviewContextOptions,
): Promise<string> => {
  const { template, settings } = await loadPosKotPrintResources(accessToken);
  if (!template.trim()) {
    throw new Error('KOT template is not configured.');
  }

  const data = buildKotDataFromPos(state, derived, lines, options);
  return renderKotHtml(template, settings, data);
};

/** True when BILL/KOT HTML was cached from POST /auth/select-register. */
export const hasRegisterPrintTemplatesCached = (): boolean => {
  const restaurantId = getAuthSession()?.user.restaurantId?.trim();
  if (!restaurantId) return false;
  const cache = loadRegisterPrintCache(restaurantId);
  return Boolean(cache?.bill.html.trim() || cache?.kot.html.trim());
};
