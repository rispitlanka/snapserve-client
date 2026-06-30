import type { RestaurantDetails } from '@/lib/auth';
import type { BillPreviewStoreInfo } from './bill-preview-data';

const STORAGE_PREFIX = 'snapserve:restaurantBranding:v1:';

export type CachedRestaurantBranding = {
  restaurantId: string;
  logoUrl?: string;
  store?: BillPreviewStoreInfo;
  cachedAt: string;
};

const storageKey = (restaurantId: string) =>
  `${STORAGE_PREFIX}${restaurantId.trim() || 'unknown'}`;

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
  }
  return '';
};

export const restaurantDetailsToBillStore = (
  restaurant: RestaurantDetails | null,
): BillPreviewStoreInfo | undefined => {
  if (!restaurant) return undefined;
  const store: BillPreviewStoreInfo = {
    displayName: restaurant.displayName?.trim() || undefined,
    addressLine1: restaurant.addressLine1?.trim() || undefined,
    addressLine2: restaurant.addressLine2?.trim() || undefined,
    city: restaurant.city?.trim() || undefined,
    mobileNumber: restaurant.mobileNumber?.trim() || undefined,
    email: restaurant.email?.trim() || undefined,
  };
  return Object.values(store).some(Boolean) ? store : undefined;
};

export const billPreviewBrandingFromRestaurant = (
  restaurant: RestaurantDetails | null,
): { logoUrl: string; store?: BillPreviewStoreInfo } => ({
  logoUrl: restaurant?.logoUrl?.trim() ?? '',
  store: restaurantDetailsToBillStore(restaurant),
});

export const restaurantDetailsToBranding = (
  restaurantId: string,
  restaurant: RestaurantDetails | null,
): CachedRestaurantBranding | null => {
  const id = restaurantId.trim();
  if (!id || !restaurant) return null;

  const logoUrl = restaurant.logoUrl?.trim() || '';
  const store = restaurantDetailsToBillStore(restaurant) ?? {};

  const hasStore = Object.values(store).some(Boolean);
  if (!logoUrl && !hasStore) return null;

  return {
    restaurantId: id,
    ...(logoUrl ? { logoUrl } : {}),
    ...(hasStore ? { store } : {}),
    cachedAt: new Date().toISOString(),
  };
};

/** Extract branding from POST /auth/select-register (or similar) payloads. */
export const parseRestaurantBrandingFromResponse = (
  raw: unknown,
  restaurantId: string,
): CachedRestaurantBranding | null => {
  const id = restaurantId.trim();
  if (!id) return null;

  const root = asRecord(raw) ?? {};
  const data = asRecord(root.data) ?? root;
  const restaurant =
    asRecord(data.restaurant) ?? asRecord(data.restaurantDetails);
  const source = restaurant ?? data;

  const logoUrl = pickString(source, [
    'logoUrl',
    'logo_url',
    'logo',
    'image',
    'photo',
  ]);
  const store: BillPreviewStoreInfo = {
    displayName: pickString(source, [
      'displayName',
      'display_name',
      'name',
      'restaurantName',
    ]),
    addressLine1: pickString(source, [
      'addressLine1',
      'address_line1',
      'address',
    ]),
    addressLine2: pickString(source, ['addressLine2', 'address_line2']),
    city: pickString(source, ['city']),
    mobileNumber: pickString(source, [
      'mobileNumber',
      'mobile_number',
      'phone',
      'contactNumber',
    ]),
    email: pickString(source, ['email']),
  };

  const hasStore = Object.values(store).some(Boolean);
  if (!logoUrl && !hasStore) return null;

  return {
    restaurantId: id,
    ...(logoUrl ? { logoUrl } : {}),
    ...(hasStore ? { store } : {}),
    cachedAt: new Date().toISOString(),
  };
};

export const saveRestaurantBrandingCache = (
  branding: CachedRestaurantBranding,
): void => {
  if (typeof window === 'undefined' || !branding.restaurantId.trim()) return;
  try {
    const existing = loadRestaurantBrandingCache(branding.restaurantId);
    const merged: CachedRestaurantBranding = {
      restaurantId: branding.restaurantId.trim(),
      logoUrl:
        branding.logoUrl?.trim() || existing?.logoUrl?.trim() || undefined,
      store: { ...(existing?.store ?? {}), ...(branding.store ?? {}) },
      cachedAt: branding.cachedAt || new Date().toISOString(),
    };
    if (!merged.logoUrl && !Object.values(merged.store ?? {}).some(Boolean))
      return;
    localStorage.setItem(
      storageKey(branding.restaurantId),
      JSON.stringify(merged),
    );
  } catch {
    /* quota */
  }
};

export const loadRestaurantBrandingCache = (
  restaurantId: string,
): CachedRestaurantBranding | null => {
  if (typeof window === 'undefined' || !restaurantId.trim()) return null;
  try {
    const raw = localStorage.getItem(storageKey(restaurantId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedRestaurantBranding>;
    if (!parsed || typeof parsed !== 'object') return null;
    const store = parsed.store;
    const normalizedStore =
      store && typeof store === 'object' && !Array.isArray(store)
        ? (store as BillPreviewStoreInfo)
        : undefined;
    const logoUrl =
      typeof parsed.logoUrl === 'string' ? parsed.logoUrl.trim() : '';
    if (!logoUrl && !normalizedStore) return null;
    return {
      restaurantId: String(parsed.restaurantId ?? restaurantId).trim(),
      ...(logoUrl ? { logoUrl } : {}),
      ...(normalizedStore ? { store: normalizedStore } : {}),
      cachedAt: String(parsed.cachedAt ?? ''),
    };
  } catch {
    return null;
  }
};
