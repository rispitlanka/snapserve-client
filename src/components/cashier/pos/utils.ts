import type {
  CustomerChoice,
  CustomerRecord,
  MenuItem,
  MenuRecord,
} from './types';

export const toText = (
  record: Record<string, unknown>,
  keys: string[],
  fallback = '',
): string => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value))
      return String(value);
  }
  return fallback;
};

export const normalizeMenuItem = (
  raw: MenuRecord,
  index: number,
): MenuItem => ({
  id: toText(raw, ['id', '_id', 'menuItemId', 'itemId'], `menu-${index + 1}`),
  name: toText(raw, ['name', 'itemName', 'title'], `Item ${index + 1}`),
  category: toText(
    raw,
    ['categoryName', 'category', 'groupName'],
    'Uncategorized',
  ),
  categoryIconUrl:
    toText(raw, ['categoryIconUrl', 'categoryIcon']) ||
    (raw.category &&
    typeof raw.category === 'object' &&
    !Array.isArray(raw.category)
      ? toText(raw.category as Record<string, unknown>, ['iconUrl', 'icon'])
      : ''),
  price:
    Number(
      raw.price ??
        raw.sellingPrice ??
        raw.salePrice ??
        raw.unitPrice ??
        raw.amount,
    ) || 0,
  imageUrl: toText(
    raw,
    ['imageUrl', 'image', 'photo', 'thumbnail', 'imagePath'],
    '',
  ),
});

export const normalizeCustomer = (raw: CustomerRecord): CustomerChoice => ({
  id: toText(raw, ['id', '_id', 'customerId'], 'guest'),
  name: toText(raw, ['name', 'customerName'], 'Guest'),
  mobileNumber: toText(raw, ['mobileNumber', 'mobile', 'phone'], ''),
});
