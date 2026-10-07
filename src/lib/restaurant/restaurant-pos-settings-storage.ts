import { getRestaurantDetails } from '@/lib/auth/api';
import type { RestaurantDetails } from '@/types/auth.types';

const STORAGE_PREFIX = 'snapserve:restaurantPosSettings:v1:';

export type CachedRestaurantPosSettings = {
  restaurantId: string;
  restaurantName: string;
  imagePreviewOnPosScreen: boolean;
  brandColor: string | null;
  serviceChargeEnabled: boolean;
  serviceChargeType: 'PERCENTAGE' | 'FIXED';
  serviceChargeValue: number;
  loyaltyEnabled: boolean;
  loyaltyMargin: number;
  loyaltyPercentage: number;
  defaultBillPrintType: 'HARDCOPY' | 'SOFTCOPY' | 'ASK_EVERY_TIME';
  cachedAt: string;
};

const storageKey = (restaurantId: string) =>
  `${STORAGE_PREFIX}${restaurantId.trim() || 'unknown'}`;

export const restaurantDetailsToPosSettings = (
  restaurantId: string,
  details: RestaurantDetails | null,
): CachedRestaurantPosSettings | null => {
  const id = restaurantId.trim();
  if (!id) return null;

  return {
    restaurantId: id,
    restaurantName: details?.displayName?.trim() || 'our restaurant',
    imagePreviewOnPosScreen: details?.imagePreviewOnPosScreen ?? true,
    brandColor: details?.brandColor?.trim() || null,
    serviceChargeEnabled: details?.serviceChargeEnabled ?? false,
    serviceChargeType: details?.serviceChargeType ?? 'PERCENTAGE',
    serviceChargeValue: details?.serviceChargeValue ?? 0,
    loyaltyEnabled: details?.loyaltyEnabled ?? false,
    loyaltyMargin: details?.loyaltyMargin ?? 0,
    loyaltyPercentage: details?.loyaltyPercentage ?? 0,
    defaultBillPrintType: details?.defaultBillPrintType ?? 'HARDCOPY',
    cachedAt: new Date().toISOString(),
  };
};

export const saveRestaurantPosSettingsCache = (
  settings: CachedRestaurantPosSettings,
): void => {
  if (typeof window === 'undefined' || !settings.restaurantId.trim()) return;

  try {
    localStorage.setItem(
      storageKey(settings.restaurantId),
      JSON.stringify(settings),
    );
  } catch {
    /* quota */
  }
};

export const loadRestaurantPosSettingsCache = (
  restaurantId: string,
): CachedRestaurantPosSettings | null => {
  if (typeof window === 'undefined' || !restaurantId.trim()) return null;

  try {
    const raw = localStorage.getItem(storageKey(restaurantId));
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<CachedRestaurantPosSettings>;
    if (!parsed || typeof parsed !== 'object') return null;

    const rawPrintType = String(
      parsed.defaultBillPrintType ?? '',
    ).toUpperCase();
    const defaultBillPrintType =
      rawPrintType === 'SOFTCOPY' || rawPrintType === 'ASK_EVERY_TIME'
        ? rawPrintType
        : 'HARDCOPY';

    return {
      restaurantId: String(parsed.restaurantId ?? restaurantId).trim(),
      restaurantName: String(parsed.restaurantName ?? 'our restaurant').trim(),
      imagePreviewOnPosScreen: parsed.imagePreviewOnPosScreen ?? true,
      brandColor:
        typeof parsed.brandColor === 'string' && parsed.brandColor.trim()
          ? parsed.brandColor.trim()
          : null,
      serviceChargeEnabled: parsed.serviceChargeEnabled ?? false,
      serviceChargeType: parsed.serviceChargeType ?? 'PERCENTAGE',
      serviceChargeValue: parsed.serviceChargeValue ?? 0,
      loyaltyEnabled: parsed.loyaltyEnabled ?? false,
      loyaltyMargin: parsed.loyaltyMargin ?? 0,
      loyaltyPercentage: parsed.loyaltyPercentage ?? 0,
      defaultBillPrintType,
      cachedAt: String(parsed.cachedAt ?? ''),
    };
  } catch {
    return null;
  }
};

export const clearRestaurantPosSettingsCache = (
  restaurantId?: string,
): void => {
  if (typeof window === 'undefined') return;

  try {
    if (restaurantId?.trim()) {
      localStorage.removeItem(storageKey(restaurantId));
      return;
    }

    const keysToRemove: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key?.startsWith(STORAGE_PREFIX)) keysToRemove.push(key);
    }
    for (const key of keysToRemove) localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
};

/** `GET /restaurants/me` — cache POS menu image preview and brand color for cashiers. */
export const fetchAndCacheRestaurantPosSettings = async (
  accessToken: string,
  restaurantId: string,
): Promise<CachedRestaurantPosSettings | null> => {
  const details = await getRestaurantDetails(accessToken);
  const settings = restaurantDetailsToPosSettings(restaurantId, details);
  if (settings) saveRestaurantPosSettingsCache(settings);
  return settings;
};
