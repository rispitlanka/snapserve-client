import type { InventoryItem } from './types';

export type LowStockItemSummary = {
  id: string;
  name: string;
  stockQty: number;
  minStock: number;
};

/** Parses on-hand quantity from API string/number (strips thousands separators). */
export const parseInventoryQuantity = (
  value: string | number | null | undefined,
): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number.parseFloat(value.replace(/,/g, '').trim());
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

/**
 * Low stock when alert is active and on-hand quantity is at or below the minimum threshold.
 * - `alertEnabled === false` → never alert (explicitly off)
 * - `alertEnabled` omitted with `minStock` set → alert (matches typical API payloads)
 */
export const isLowStockItem = (
  item: Pick<InventoryItem, 'currentStock' | 'minStock' | 'alertEnabled'>,
): boolean => {
  const minStock = item.minStock;
  if (minStock == null || !Number.isFinite(minStock) || minStock <= 0)
    return false;
  if (item.alertEnabled === false) return false;

  const stockQty = parseInventoryQuantity(item.currentStock);
  return stockQty <= minStock;
};

export const getLowStockItems = (
  items: InventoryItem[],
  options?: { limit?: number },
): LowStockItemSummary[] => {
  const limit = options?.limit ?? 10;

  return items
    .filter(isLowStockItem)
    .map((item) => ({
      id: item.id,
      name: item.name,
      stockQty: parseInventoryQuantity(item.currentStock),
      minStock: item.minStock as number,
    }))
    .sort((a, b) => a.stockQty - b.stockQty || a.name.localeCompare(b.name))
    .slice(0, limit);
};
