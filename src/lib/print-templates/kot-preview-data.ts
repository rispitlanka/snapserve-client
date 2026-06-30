import type { OrderItem } from '@/components/cashier/pos/types';
import { formatPrintTime } from '@/lib/print-templates/format-print-datetime';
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

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const mapKotLinesToContext = (lines: OrderItem[]): KotLineContext[] =>
  lines.map((item) => {
    const name = item.name?.trim() || 'Item';
    const quantity = Math.max(1, item.quantity);
    const variantName = item.variantName?.trim() ?? '';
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

/** Rows for legacy `kot_ticket.html` layout (Item | Qty | Time). */
export const buildLegacyKotTbodyRows = (
  lines: KotLineContext[],
  time: string,
): string => {
  if (lines.length === 0) return '';
  const timeLabel = escapeHtml(time);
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
      return `<tr><td class="item-name">${escapeHtml(line.name)}${variant}${addons}${note}</td><td class="right">${line.quantity}</td><td class="right">${timeLabel}</td></tr>`;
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
        const variantName = String(line.variantName ?? '').trim();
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
  const orderNo = String(
    context.orderNo ?? context.invoiceNumber ?? context.invoiceId ?? '',
  ).trim();
  const orderType = String(
    context.orderTypeLabel ?? context.orderType ?? '',
  ).trim();
  const orderTime = String(context.orderTime ?? '').trim();

  if (orderDate) {
    out = replaceElementInnerHtml(out, 'order-date', escapeHtml(orderDate));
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

  if (lines.length > 0 && isEmptyTbody(out, 'kot-items')) {
    const rows = buildLegacyKotTbodyRows(lines, orderTime);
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
  options?: { invoiceNumber?: string; cashierName?: string },
): Record<string, unknown> => {
  const createdAt = new Date().toISOString();
  const createdDate = new Date(createdAt);
  const mappedLines = mapKotLinesToContext(lines);
  const orderType = state.orderType as OrderType;

  const invoiceNumber = options?.invoiceNumber ?? `POS-${Date.now()}`;
  const orderTime = formatPrintTime(createdDate);

  return {
    invoiceNumber,
    invoiceId: invoiceNumber,
    orderNo: invoiceNumber,
    tableName: derived.selectedTableName || '',
    table: derived.selectedTableName || '',
    orderType: ORDER_TYPE_TO_API[orderType],
    orderTypeLabel: orderTypeLabel[orderType],
    saleType: ORDER_TYPE_TO_API[orderType],
    tokenNumber: '',
    createdAt,
    orderDate: createdDate.toLocaleDateString(),
    orderTime,
    cashierName: options?.cashierName ?? 'Cashier',
    customerName:
      (state.selectedCustomer?.name ?? state.deliveryCustomerName.trim()) ||
      'Walk-in Guest',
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
      time: orderTime,
      variantName: line.variantName,
      notes: line.notes,
      addons: line.addons,
    })),
    itemsHtml: buildKotItemsHtml(mappedLines),
    itemsTbodyHtml: buildLegacyKotTbodyRows(mappedLines, orderTime),
  };
};
