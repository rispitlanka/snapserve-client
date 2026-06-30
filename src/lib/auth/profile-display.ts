import type { AuthSession, UserRole } from '@/types/auth.types';
import { getRestaurantDetails, listStaff } from './api';
import {
  loadRestaurantBrandingCache,
  restaurantDetailsToBranding,
  saveRestaurantBrandingCache,
} from '@/lib/print-templates/restaurant-branding-storage';

const getCachedRestaurantDisplayName = (
  restaurantId: string,
): string | null => {
  const cached =
    loadRestaurantBrandingCache(restaurantId)?.store?.displayName?.trim();
  return cached || null;
};

const isGenericAuthDisplayName = (name: string, role: UserRole): boolean => {
  const trimmed = name.trim().toLowerCase();
  if (!trimmed) return true;
  return trimmed === role;
};

const getAccessTokenDisplayName = (accessToken: string): string => {
  const parts = accessToken.split('.');
  if (parts.length < 2) return '';

  const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(
    base64.length + ((4 - (base64.length % 4)) % 4),
    '=',
  );
  let decoded = '';
  try {
    if (typeof atob !== 'function') return '';
    decoded = atob(padded);
  } catch {
    return '';
  }

  try {
    const payload = JSON.parse(decoded) as Record<string, unknown>;
    for (const key of [
      'name',
      'username',
      'userName',
      'fullName',
      'displayName',
    ]) {
      const value = payload[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
  } catch {
    return '';
  }

  return '';
};

const resolveCashierDisplayName = async (
  session: AuthSession,
): Promise<string> => {
  const { name, restaurantId, role } = session.user;
  const trimmedName = name?.trim() || '';
  const trimmedRestaurantId = restaurantId?.trim() || '';

  if (!isGenericAuthDisplayName(trimmedName, role)) {
    return trimmedName;
  }

  const tokenName = getAccessTokenDisplayName(session.accessToken);
  if (!isGenericAuthDisplayName(tokenName, role)) {
    return tokenName;
  }

  try {
    const staff = await listStaff(session.accessToken, trimmedRestaurantId);
    const userId = session.user.id?.trim();
    if (userId) {
      const match = staff.find((member) => member.id === userId);
      const staffName = match?.name?.trim();
      if (staffName) return staffName;
    }
  } catch {
    /* fall through */
  }

  return 'Cashier';
};

/** Header profile label: superadmin name, cashier name, restaurant admin restaurant name. */
export const resolveProfileDisplayName = async (
  session: AuthSession,
): Promise<string> => {
  const { role, name, restaurantId } = session.user;
  const trimmedName = name?.trim() || '';
  const trimmedRestaurantId = restaurantId?.trim() || '';

  if (role === 'superadmin') {
    return trimmedName || 'Super Admin';
  }

  if (role === 'cashier') {
    return resolveCashierDisplayName(session);
  }

  if (role === 'admin') {
    const cachedName = trimmedRestaurantId
      ? getCachedRestaurantDisplayName(trimmedRestaurantId)
      : null;
    if (cachedName) return cachedName;

    try {
      const details = await getRestaurantDetails(session.accessToken);
      const displayName = details?.displayName?.trim();
      if (displayName) {
        if (trimmedRestaurantId) {
          const branding = restaurantDetailsToBranding(
            trimmedRestaurantId,
            details,
          );
          if (branding) saveRestaurantBrandingCache(branding);
        }
        return displayName;
      }
    } catch {
      /* fall through to restaurant id / name */
    }

    return trimmedRestaurantId || trimmedName || 'Restaurant';
  }

  return trimmedName || 'User';
};
