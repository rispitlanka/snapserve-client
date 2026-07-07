import type { ApiOrderLineShape } from './contracts';

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const pickString = (obj: Record<string, unknown>, keys: string[]): string => {
  for (const key of keys) {
    const v = obj[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
};

const pickBool = (
  obj: Record<string, unknown>,
  keys: string[],
  fallback: boolean,
): boolean => {
  for (const key of keys) {
    const v = obj[key];
    if (typeof v === 'boolean') return v;
  }
  return fallback;
};

/** Server order-line id (`lines[].id`). Never use as menu item id. */
export const pickOrderLineIdFromRow = (row: Record<string, unknown>): string =>
  pickString(row, ['id']);

/**
 * Menu catalog id (`lines[].menuItemId`). Must not fall back to `lines[].id`
 * (that mismatch causes "Menu item not found: {lineId}" on print/update).
 */
export const pickMenuItemIdFromOrderLine = (
  row: Record<string, unknown>,
): string => {
  const direct = pickString(row, [
    'menuItemId',
    'menu_item_id',
    'itemId',
    'item_id',
  ]);
  if (direct) return direct;
  const menuItem = asRecord(row.menuItem) ?? asRecord(row.menu_item);
  return menuItem ? pickString(menuItem, ['id', 'menuItemId']) : '';
};

/**
 * Maps a raw API order line to normalized KOT/cart fields.
 *
 * API field aliases (Phase 0 contract):
 * | API | POS cart |
 * |-----|----------|
 * | `id`, `orderLineId`, `line_id` | `serverOrderLineId` |
 * | `kotPrinted`, `kot_printed` | `kotPrinted` |
 * | `kotPrintedAt`, `kot_printed_at` (non-null) | `kotPrinted === true` |
 * | `menuItemId`, `menu_item_id` | `menuItemId` |
 * | `menuItem.kotEnabled`, `kotEnabled` | `kotEnabled` |
 */
export const mapApiOrderLineToCart = (
  row: Record<string, unknown>,
): ApiOrderLineShape => {
  const id = pickOrderLineIdFromRow(row);
  const menuItemId = pickMenuItemIdFromOrderLine(row);

  const kotPrintedAt =
    pickString(row, ['kotPrintedAt', 'kot_printed_at']) || null;
  const kotPrintedExplicit = pickBool(
    row,
    ['kotPrinted', 'kot_printed'],
    false,
  );
  const kotPrinted = kotPrintedExplicit || Boolean(kotPrintedAt);

  const menuItem = asRecord(row.menuItem) ?? asRecord(row.menu_item);
  const kotEnabled = pickBool(
    row,
    ['kotEnabled', 'kot_enabled'],
    menuItem ? pickBool(menuItem, ['kotEnabled', 'kot_enabled'], true) : true,
  );

  return {
    id,
    menuItemId,
    kotPrinted,
    kotPrintedAt,
    kotEnabled,
  };
};

/** Fields added to POS `OrderItem` when syncing with the server (Phase 4+). */
export interface CartLinePrintFields {
  serverOrderLineId?: string;
  kotPrinted?: boolean;
  kotEnabled?: boolean;
}

export const applyApiOrderLineToCartLine = <T extends CartLinePrintFields>(
  cartLine: T,
  apiLine: ApiOrderLineShape,
): T => ({
  ...cartLine,
  serverOrderLineId: apiLine.id || cartLine.serverOrderLineId,
  kotPrinted: apiLine.kotPrinted,
  kotEnabled: apiLine.kotEnabled,
});

/**
 * Line IDs to send to PATCH /orders/{id}/kot/print — unprinted lines with server IDs only.
 */
export const getUnprintedKotLineIds = (
  items: CartLinePrintFields[],
): string[] =>
  items
    .filter(
      (item) =>
        item.kotEnabled !== false &&
        !item.kotPrinted &&
        typeof item.serverOrderLineId === 'string' &&
        item.serverOrderLineId.trim(),
    )
    .map((item) => item.serverOrderLineId!.trim());

export const hasUnprintedKotItems = (items: CartLinePrintFields[]): boolean =>
  getUnprintedKotLineIds(items).length > 0;

export const hasKotEligibleItems = (items: CartLinePrintFields[]): boolean =>
  items.some((item) => item.kotEnabled !== false);
