type SkuRecord = {
  sku?: string | null;
  createdAt?: string;
  id?: string;
};

/** Most recently created record that has a SKU (by createdAt, then id). */
export const resolveLastSku = (records: SkuRecord[]): string => {
  const withSku = records.filter((item) => item.sku?.trim());
  if (withSku.length === 0) return '';

  withSku.sort((a, b) => {
    const dateA = new Date(a.createdAt || 0).getTime();
    const dateB = new Date(b.createdAt || 0).getTime();
    if (dateA !== dateB) return dateA - dateB;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });

  return withSku[withSku.length - 1]?.sku?.trim() ?? '';
};

/** Increment trailing digits in a SKU (e.g. ITEM-001 → ITEM-002). */
export const suggestNextSku = (lastSku: string): string => {
  const trimmed = lastSku.trim();
  if (!trimmed) return '';

  const match = trimmed.match(/^(.*?)(\d+)$/);
  if (!match) return trimmed;

  const prefix = match[1];
  const numStr = match[2];
  const nextNum = Number(numStr) + 1;
  if (!Number.isFinite(nextNum)) return trimmed;

  return `${prefix}${String(nextNum).padStart(numStr.length, '0')}`;
};

export const suggestNextSkuFromRecords = (records: SkuRecord[]): string =>
  suggestNextSku(resolveLastSku(records));
