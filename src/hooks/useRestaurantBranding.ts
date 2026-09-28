'use client';

import { getAuthSession, getRestaurantDetails } from '@/lib/auth';
import {
  loadRestaurantBrandingCache,
  restaurantDetailsToBranding,
  saveRestaurantBrandingCache,
} from '@/lib/print-templates/restaurant-branding-storage';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';

export type AppBranding = {
  name: string;
  logoUrl: string;
  isRestaurant: boolean;
};

const DEFAULT_BRANDING: AppBranding = {
  name: 'Snapserve',
  logoUrl: '/images/logo/logo-icon.svg',
  isRestaurant: false,
};

const subscribeToCache = () => () => {};

/** Serialized so the snapshot is referentially stable between renders. */
const readCachedBrandingSnapshot = (): string => {
  const user = getAuthSession()?.user;
  if (!user || user.role === 'superadmin') return '';
  const restaurantId = user.restaurantId?.trim() ?? '';
  const cached = restaurantId
    ? loadRestaurantBrandingCache(restaurantId)
    : null;
  return JSON.stringify({
    name: cached?.store?.displayName?.trim() || restaurantId || 'Restaurant',
    logoUrl: cached?.logoUrl?.trim() ?? '',
  });
};

/** Restaurant logo + name for admin/cashier chrome; Snapserve for everyone else. */
export function useRestaurantBranding(): AppBranding {
  const cachedSnapshot = useSyncExternalStore(
    subscribeToCache,
    readCachedBrandingSnapshot,
    () => '',
  );
  const [fetched, setFetched] = useState<{
    name: string;
    logoUrl: string;
  } | null>(null);

  const isRestaurant = cachedSnapshot !== '';

  useEffect(() => {
    if (!isRestaurant) return;
    const session = getAuthSession();
    if (!session) return;

    let cancelled = false;
    const restaurantId = session.user.restaurantId?.trim() ?? '';
    getRestaurantDetails(session.accessToken)
      .then((details) => {
        if (cancelled || !details) return;
        if (restaurantId) {
          const cache = restaurantDetailsToBranding(restaurantId, details);
          if (cache) saveRestaurantBrandingCache(cache);
        }
        setFetched({
          name: details.displayName?.trim() ?? '',
          logoUrl: details.logoUrl?.trim() ?? '',
        });
      })
      .catch(() => {
        /* cashiers may not have access to /restaurants/me — keep cache */
      });

    return () => {
      cancelled = true;
    };
  }, [isRestaurant]);

  return useMemo(() => {
    if (!isRestaurant) return DEFAULT_BRANDING;
    const cached = JSON.parse(cachedSnapshot) as {
      name: string;
      logoUrl: string;
    };
    return {
      name: fetched?.name || cached.name,
      logoUrl: fetched?.logoUrl || cached.logoUrl,
      isRestaurant: true,
    };
  }, [cachedSnapshot, fetched, isRestaurant]);
}
