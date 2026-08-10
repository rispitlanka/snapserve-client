import type { OrderItem } from '../types';

const STORAGE_PREFIX = 'snapserve:kotPrinted:v1:';

export type KotPrintedRecord = {
  orderId: string;
  printedItems: Record<string, number>;
};

/** Stable key per cart line identity (menu + variant). */
export const kotItemKey = (item: OrderItem): string => {
  const menuId = item.menuItemId?.trim() || item.id?.trim() || item.lineId;
  const variantId = item.variantId?.trim();
  return variantId ? `${menuId}:${variantId}` : menuId;
};

const storageKey = (orderId: string) => `${STORAGE_PREFIX}${orderId.trim()}`;

const isKotEligible = (item: OrderItem): boolean => item.kotEnabled !== false;

export const loadKotPrintedRecord = (
  orderId: string,
): KotPrintedRecord | null => {
  if (typeof window === 'undefined' || !orderId.trim()) return null;
  try {
    const raw = localStorage.getItem(storageKey(orderId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<KotPrintedRecord>;
    if (!parsed || typeof parsed !== 'object') return null;
    const printedItems = parsed.printedItems;
    if (
      !printedItems ||
      typeof printedItems !== 'object' ||
      Array.isArray(printedItems)
    ) {
      return null;
    }
    const normalized: Record<string, number> = {};
    for (const [key, value] of Object.entries(printedItems)) {
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
        normalized[key] = value;
      }
    }
    return { orderId: orderId.trim(), printedItems: normalized };
  } catch {
    return null;
  }
};

export const saveKotPrintedRecord = (record: KotPrintedRecord): void => {
  if (typeof window === 'undefined' || !record.orderId.trim()) return;
  try {
    localStorage.setItem(storageKey(record.orderId), JSON.stringify(record));
  } catch {
    /* quota */
  }
};

export const clearKotPrintedRecord = (orderId: string): void => {
  if (typeof window === 'undefined' || !orderId.trim()) return;
  try {
    localStorage.removeItem(storageKey(orderId));
  } catch {
    /* ignore */
  }
};

/** Move printed-qty history when a draft receives its first stable server order id. */
export const migrateKotPrintedRecord = (
  fromOrderId: string,
  toOrderId: string,
): void => {
  const from = fromOrderId.trim();
  const to = toOrderId.trim();
  if (!from || !to || from === to) return;

  const source = loadKotPrintedRecord(from);
  if (!source) return;

  const target = loadKotPrintedRecord(to);
  const merged: Record<string, number> = { ...(target?.printedItems ?? {}) };
  for (const [key, qty] of Object.entries(source.printedItems)) {
    merged[key] = Math.max(merged[key] ?? 0, qty);
  }
  saveKotPrintedRecord({ orderId: to, printedItems: merged });
  clearKotPrintedRecord(from);
};

const aggregateCurrentQuantities = (
  items: OrderItem[],
): Map<string, { total: number; lines: OrderItem[] }> => {
  const byKey = new Map<string, { total: number; lines: OrderItem[] }>();
  for (const item of items.filter(isKotEligible)) {
    const key = kotItemKey(item);
    const entry = byKey.get(key) ?? { total: 0, lines: [] };
    entry.total += item.quantity;
    entry.lines.push(item);
    byKey.set(key, entry);
  }
  return byKey;
};

export type KotPrintPlan = {
  linesForPrint: OrderItem[];
  lineIdsForApi: string[];
  nextPrintedItems: Record<string, number>;
};

/**
 * Compare cart quantities to stored printed quantities.
 * Returns only the delta to render/print, or null when nothing new.
 */
export const getKotPrintPlan = (
  orderId: string,
  items: OrderItem[],
): KotPrintPlan | null => {
  const orderKey = orderId.trim();
  if (!orderKey) return null;

  const stored = loadKotPrintedRecord(orderKey)?.printedItems ?? {};
  const currentByKey = aggregateCurrentQuantities(items);

  const linesForPrint: OrderItem[] = [];
  const lineIdsForApi = new Set<string>();
  const nextPrintedItems: Record<string, number> = { ...stored };
  let hasDelta = false;

  for (const [key, { total, lines }] of currentByKey) {
    const alreadyPrinted = stored[key] ?? 0;
    const delta = total - alreadyPrinted;
    if (delta <= 0) continue;

    hasDelta = true;
    nextPrintedItems[key] = total;

    const template = lines[0];
    linesForPrint.push({ ...template, quantity: delta });

    for (const line of lines) {
      if (line.kotPrinted) continue;
      const serverId = line.serverOrderLineId?.trim();
      if (serverId) lineIdsForApi.add(serverId);
    }
  }

  if (!hasDelta) return null;

  return {
    linesForPrint,
    lineIdsForApi: [...lineIdsForApi],
    nextPrintedItems,
  };
};

export const hasKotPrintDelta = (
  orderId: string,
  items: OrderItem[],
): boolean => getKotPrintPlan(orderId, items) !== null;

/** True when this order already had at least one KOT print (subsequent ticket). */
export const hasKotPrintedHistory = (orderId: string): boolean => {
  const record = loadKotPrintedRecord(orderId);
  return record !== null && Object.keys(record.printedItems).length > 0;
};
