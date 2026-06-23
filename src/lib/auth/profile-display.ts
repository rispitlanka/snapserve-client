import type { AuthSession } from "@/types/auth.types";
import { getRestaurantDetails } from "./api";
import {
  loadRestaurantBrandingCache,
  restaurantDetailsToBranding,
  saveRestaurantBrandingCache,
} from "@/lib/print-templates/restaurant-branding-storage";

const getCachedRestaurantDisplayName = (restaurantId: string): string | null => {
  const cached = loadRestaurantBrandingCache(restaurantId)?.store?.displayName?.trim();
  return cached || null;
};

/** Header profile label: superadmin name, cashier name, restaurant admin restaurant name. */
export const resolveProfileDisplayName = async (session: AuthSession): Promise<string> => {
  const { role, name, restaurantId } = session.user;
  const trimmedName = name?.trim() || "";
  const trimmedRestaurantId = restaurantId?.trim() || "";

  if (role === "superadmin") {
    return trimmedName || "Super Admin";
  }

  if (role === "cashier") {
    return trimmedName || trimmedRestaurantId || "Cashier";
  }

  if (role === "admin") {
    const cachedName = trimmedRestaurantId
      ? getCachedRestaurantDisplayName(trimmedRestaurantId)
      : null;
    if (cachedName) return cachedName;

    try {
      const details = await getRestaurantDetails(session.accessToken);
      const displayName = details?.displayName?.trim();
      if (displayName) {
        if (trimmedRestaurantId) {
          const branding = restaurantDetailsToBranding(trimmedRestaurantId, details);
          if (branding) saveRestaurantBrandingCache(branding);
        }
        return displayName;
      }
    } catch {
      /* fall through to restaurant id / name */
    }

    return trimmedRestaurantId || trimmedName || "Restaurant";
  }

  return trimmedName || "User";
};
