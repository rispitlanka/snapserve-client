import type { OrderItem } from '@/components/cashier/pos/types';
import {
  formatPrintDate,
  formatPrintTime,
} from '@/lib/print-templates/format-print-datetime';
import { isDefaultVariantName } from '@/lib/menu/constants';
import {
  ORDER_TYPE_TO_API,
  orderTypeLabel,
  type OrderType,
  type POSDerived,
  type POSState,
} from '@/components/cashier/pos/state/pos.types';

export type KotLineContext = {
  orderLineId: string;
  name: string;
  quantity: number;
  variantName: string;
  notes: string;
  addons: Array<{ name: string; quantity: number }>;
  itemName: string;
  menuItemName: string;
  qty: number;
};

export type KotPreviewContextOptions = {
  invoiceNumber?: string;
  cashierName?: string;
  /** True when this order already has KOT-printed items (subsequent kitchen ticket). */
  isRunningOrder?: boolean;
};

const WALK_IN_GUEST = 'Walk-in Guest';

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Hide default/base variant names from KOT output. */
export const normalizeKotVariantName = (variantName: string): string => {
  const trimmed = variantName.trim();
  return trimmed && !isDefaultVariantName(trimmed) ? trimmed : '';
};

export const resolveKotOrderStatusLabel = (isRunningOrder: boolean): string =>
  isRunningOrder ? 'RUNNING ORDER' : 'NEW ORDER';

export const resolveKotOrderTypeDisplay = (
  orderType: OrderType,
  tableName: string,
): string => {
  const label = orderTypeLabel[orderType];
  if (orderType === 'DINEIN') {
    const table = tableName.trim();
    return table ? `${label} · Table ${table}` : label;
  }
  return label;
};

export const resolveKotShowCustomerName = (customerName: string): boolean => {
  const trimmed = customerName.trim();
  return (
    Boolean(trimmed) && trimmed.toLowerCase() !== WALK_IN_GUEST.toLowerCase()
  );
};

export const mapKotLinesToContext = (lines: OrderItem[]): KotLineContext[] =>
  lines.map((item) => {
    const name = item.name?.trim() || 'Item';
    const quantity = Math.max(1, item.quantity);
    const variantName = normalizeKotVariantName(item.variantName ?? '');
    const addons = (item.addons ?? []).map((a) => ({
      name: a.name,
      quantity: 1,
    }));
    return {
      orderLineId: item.serverOrderLineId ?? item.lineId,
      name,
      quantity,
      variantName,
      notes: item.notes?.trim() ?? '',
      addons,
      itemName: name,
      menuItemName: name,
      qty: quantity,
    };
  });

/** Pre-rendered rows for legacy templates that use {{{itemsHtml}}}. */
export const buildKotItemsHtml = (lines: KotLineContext[]): string => {
  if (lines.length === 0) return '';
  const rows = lines
    .map((line) => {
      const variant = line.variantName
        ? ` <small>(${escapeHtml(line.variantName)})</small>`
        : '';
      const addons = (line.addons ?? [])
        .map((a) => `<br><small>+ ${escapeHtml(a.name)}</small>`)
        .join('');
      const note = line.notes?.trim()
        ? `<br><small class="item-note">Note: ${escapeHtml(line.notes.trim())}</small>`
        : '';
      return `<tr><td style="text-align:right;padding:2px 4px;">${line.quantity}</td><td style="padding:2px 4px;"><strong>${escapeHtml(line.name)}</strong>${variant}${addons}${note}</td></tr>`;
    })
    .join('');
  return `<table style="width:100%;border-collapse:collapse;font-size:12px;">${rows}</table>`;
};

/** Rows for legacy KOT layout (Item | Qty). */
export const buildLegacyKotTbodyRows = (lines: KotLineContext[]): string => {
  if (lines.length === 0) return '';
  return lines
    .map((line) => {
      const variant = line.variantName
        ? `<br><small>${escapeHtml(line.variantName)}</small>`
        : '';
      const addons = (line.addons ?? [])
        .map((a) => `<br><small>+ ${escapeHtml(a.name)}</small>`)
        .join('');
      const note = line.notes?.trim()
        ? `<br><small class="item-note">Note: ${escapeHtml(line.notes.trim())}</small>`
        : '';
      return `<tr><td class="item-name">${escapeHtml(line.name)}${variant}${addons}${note}</td><td class="right">${line.quantity}</td></tr>`;
    })
    .join('');
};

const asLineRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

/** Normalize `lines` / `items` / `orderLines` arrays from a render context. */
export const extractKotLinesFromContext = (
  context: Record<string, unknown>,
): KotLineContext[] => {
  for (const key of ['lines', 'orderLines', 'items']) {
    const candidate = context[key];
    if (!Array.isArray(candidate) || candidate.length === 0) continue;

    const mapped = candidate
      .map((row) => {
        const line = asLineRecord(row);
        if (!line) return null;
        const name = String(
          line.name ?? line.itemName ?? line.menuItemName ?? '',
        ).trim();
        if (!name) return null;
        const quantity = Math.max(
          1,
          Number(line.quantity ?? line.qty ?? 1) || 1,
        );
        const variantName = normalizeKotVariantName(
          String(line.variantName ?? ''),
        );
        const addonsRaw = Array.isArray(line.addons) ? line.addons : [];
        const addons = addonsRaw
          .map((addon) => {
            const a = asLineRecord(addon);
            if (!a) return null;
            const addonName = String(a.name ?? '').trim();
            if (!addonName) return null;
            return {
              name: addonName,
              quantity: Math.max(1, Number(a.quantity ?? 1) || 1),
            };
          })
          .filter((a): a is { name: string; quantity: number } => Boolean(a));

        return {
          orderLineId: String(line.orderLineId ?? line.id ?? ''),
          name,
          quantity,
          variantName,
          notes: String(line.notes ?? '').trim(),
          addons,
          itemName: name,
          menuItemName: name,
          qty: quantity,
        } satisfies KotLineContext;
      })
      .filter((line): line is KotLineContext => Boolean(line));

    if (mapped.length > 0) return mapped;
  }

  return [];
};

const KOT_LINE_ARRAY_KEYS = ['lines', 'orderLines', 'items'] as const;

/** Strip default variant names from line arrays before Handlebars render. */
export const sanitizeKotRenderContext = (
  context: Record<string, unknown>,
): Record<string, unknown> => {
  const out = { ...context };

  for (const key of KOT_LINE_ARRAY_KEYS) {
    const candidate = out[key];
    if (!Array.isArray(candidate)) continue;

    out[key] = candidate.map((row) => {
      const line = asLineRecord(row);
      if (!line) return row;
      return {
        ...line,
        variantName: normalizeKotVariantName(String(line.variantName ?? '')),
      };
    });
  }

  const normalizedLines = extractKotLinesFromContext(out);
  if (normalizedLines.length > 0) {
    out.itemsHtml = buildKotItemsHtml(normalizedLines);
    out.itemsTbodyHtml = buildLegacyKotTbodyRows(normalizedLines);
  }

  return out;
};

const replaceElementInnerHtml = (
  html: string,
  elementId: string,
  innerHtml: string,
): string =>
  html.replace(
    new RegExp(
      `(<[^>]*\\bid=["']${elementId}["'][^>]*>)([\\s\\S]*?)(</[^>]+>)`,
      'i',
    ),
    `$1${innerHtml}$3`,
  );

const isEmptyTbody = (html: string, elementId: string): boolean => {
  const match = html.match(
    new RegExp(
      `<tbody[^>]*\\bid=["']${elementId}["'][^>]*>([\\s\\S]*?)</tbody>`,
      'i',
    ),
  );
  if (!match) return false;
  return match[1].replace(/\s/g, '').length === 0;
};

/**
 * Legacy KOT templates used inline `<script>` to populate rows. Preview iframes use
 * `sandbox=""` (no scripts), so inject order metadata and line rows after Handlebars.
 */
export const hydrateLegacyKotTemplate = (
  html: string,
  context: Record<string, unknown>,
): string => {
  const lines = extractKotLinesFromContext(context);
  let out = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');

  const orderDate = String(context.orderDate ?? '').trim();
  const orderTime = String(context.orderTime ?? '').trim();
  const orderDateTimeLine = String(
    context.orderDateTimeLine ??
      (orderDate && orderTime ? `${orderDate} - ${orderTime}` : orderDate),
  ).trim();
  const orderNo = String(
    context.orderNo ?? context.invoiceNumber ?? context.invoiceId ?? '',
  ).trim();
  const orderType = String(
    context.orderTypeDisplay ??
      context.orderTypeLabel ??
      context.orderType ??
      '',
  ).trim();

  if (orderDateTimeLine) {
    out = replaceElementInnerHtml(
      out,
      'order-datetime',
      escapeHtml(orderDateTimeLine),
    );
  }
  if (orderDate) {
    out = replaceElementInnerHtml(
      out,
      'order-date',
      escapeHtml(orderDateTimeLine),
    );
  }
  if (orderNo) {
    out = replaceElementInnerHtml(
      out,
      'order-no',
      `Order No: <strong>${escapeHtml(orderNo)}</strong>`,
    );
  }
  if (orderType) {
    out = replaceElementInnerHtml(out, 'order-type', escapeHtml(orderType));
  }

  const customerName = String(context.customerName ?? '').trim();
  if (context.showCustomerName && customerName) {
    out = replaceElementInnerHtml(
      out,
      'customer-name',
      escapeHtml(customerName),
    );
  }

  if (lines.length > 0 && isEmptyTbody(out, 'kot-items')) {
    const rows = buildLegacyKotTbodyRows(lines);
    out = out.replace(
      /(<tbody[^>]*\bid=["']kot-items["'][^>]*>)\s*(<\/tbody>)/i,
      `$1${rows}$2`,
    );
  }

  return out;
};

export const buildKotPreviewContext = (
  state: POSState,
  derived: POSDerived,
  lines: OrderItem[],
  options?: KotPreviewContextOptions,
): Record<string, unknown> => {
  const createdAt = new Date().toISOString();
  const createdDate = new Date(createdAt);
  const mappedLines = mapKotLinesToContext(lines);
  const orderType = state.orderType as OrderType;
  const isRunningOrder = options?.isRunningOrder ?? false;

  const invoiceNumber = options?.invoiceNumber ?? `POS-${Date.now()}`;
  const orderDate = formatPrintDate(createdDate);
  const orderTime = formatPrintTime(createdDate);
  const tableName = derived.selectedTableName || '';
  const customerName =
    (state.selectedCustomer?.name ?? state.deliveryCustomerName.trim()) ||
    WALK_IN_GUEST;

  return {
    invoiceNumber,
    invoiceId: invoiceNumber,
    orderNo: invoiceNumber,
    tableName,
    table: tableName,
    orderType: ORDER_TYPE_TO_API[orderType],
    orderTypeLabel: orderTypeLabel[orderType],
    orderTypeDisplay: resolveKotOrderTypeDisplay(orderType, tableName),
    saleType: ORDER_TYPE_TO_API[orderType],
    tokenNumber: '',
    createdAt,
    orderDate,
    orderTime,
    orderDateTimeLine: `${orderDate} - ${orderTime}`,
    orderStatusLabel: resolveKotOrderStatusLabel(isRunningOrder),
    isRunningOrder,
    cashierName: options?.cashierName ?? 'Cashier',
    customerName,
    showCustomerName: resolveKotShowCustomerName(customerName),
    showItemDetails: true,
    lines: mappedLines,
    orderLines: mappedLines,
    items: mappedLines.map((line) => ({
      id: line.orderLineId,
      name: line.name,
      itemName: line.name,
      menuItemName: line.name,
      quantity: line.quantity,
      qty: line.quantity,
      variantName: line.variantName,
      notes: line.notes,
      addons: line.addons,
    })),
    itemsHtml: buildKotItemsHtml(mappedLines),
    itemsTbodyHtml: buildLegacyKotTbodyRows(mappedLines),
  };
};
