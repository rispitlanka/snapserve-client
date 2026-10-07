import { listRestaurants } from '@/lib/auth';
import { normalizeRestaurantType } from '@/lib/restaurant-types';
import type { RestaurantProfileFormValues } from '@/components/restaurant/RestaurantProfileFormFields';
import { canonicalizeSriLankaLocation } from '@/lib/location/sri-lanka-provinces';

type DefaultBillPrintType = 'HARDCOPY' | 'SOFTCOPY' | 'ASK_EVERY_TIME';

const normalizeDefaultBillPrintType = (value: unknown): DefaultBillPrintType =>
  value === 'SOFTCOPY' || value === 'ASK_EVERY_TIME' ? value : 'HARDCOPY';

export type SuperadminRestaurant = {
  id: string;
  restaurantId: string;
  displayName: string;
  restaurantType: string;
  address: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  province: string;
  postalCode: string;
  country: string;
  mobileNumber: string;
  email: string;
  website: string;
  brn: string;
  taxId: string;
  isActive: boolean;
  logoUrl?: string | null;
  brandColor?: string | null;
  imagePreviewOnPosScreen?: boolean;
  serviceChargeEnabled?: boolean;
  serviceChargeType?: 'PERCENTAGE' | 'FIXED';
  serviceChargeValue?: number;
  defaultBillPrintType?: DefaultBillPrintType;
};

export type SuperadminRestaurantEditForm = RestaurantProfileFormValues & {
  isActive: boolean;
};

export const DEFAULT_RESTAURANT_ADD_FORM: SuperadminRestaurantEditForm = {
  businessId: '',
  displayName: '',
  restaurantType: 'FOOD_STALL',
  logoUrl: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  province: '',
  postalCode: '',
  country: '',
  mobileNumber: '',
  email: '',
  website: '',
  businessRegistrationNumber: '',
  taxId: '',
  isActive: true,
  brandColor: '',
  imagePreviewOnPosScreen: true,
  serviceChargeEnabled: false,
  serviceChargeType: 'PERCENTAGE',
  serviceChargeValue: 0,
  defaultBillPrintType: 'HARDCOPY',
};

const unwrapRestaurantList = (
  rawData: unknown,
): Array<Record<string, unknown>> => {
  if (Array.isArray(rawData)) return rawData as Array<Record<string, unknown>>;
  if (Array.isArray((rawData as { data?: unknown[] })?.data)) {
    return (rawData as { data: unknown[] }).data as Array<
      Record<string, unknown>
    >;
  }
  return [];
};

export const mapSuperadminRestaurantList = (
  rawData: unknown,
): SuperadminRestaurant[] => {
  const list = unwrapRestaurantList(rawData);

  const mapped = list.map((item, index) => {
    const location = canonicalizeSriLankaLocation(
      String(item.country ?? '').trim(),
      String(item.province ?? item.state ?? '').trim(),
      String(item.city ?? '').trim(),
    );

    return {
      id: String(item.id ?? item.restaurantId ?? `restaurant-${index}`),
      restaurantId:
        (item.restaurantId as string) ||
        (item.id as string) ||
        `RST${String(index + 1).padStart(3, '0')}`,
      displayName: String(item.displayName ?? item.name ?? 'Restaurant').trim(),
      restaurantType: normalizeRestaurantType(
        String(item.restaurantType ?? item.type ?? ''),
      ),
      address: String(item.address ?? '').trim(),
      addressLine1: String(
        item.addressLine1 ?? item.address_line1 ?? '',
      ).trim(),
      addressLine2: String(
        item.addressLine2 ?? item.address_line2 ?? '',
      ).trim(),
      city: location.city,
      province: location.province,
      postalCode: String(
        item.postalCode ?? item.postal_code ?? item.zipCode ?? '',
      ).trim(),
      country: location.country,
      mobileNumber: String(
        item.mobileNumber ?? item.mobile_number ?? item.mobile ?? '',
      ).trim(),
      email: String(item.email ?? '').trim(),
      website: String(item.website ?? '').trim(),
      brn: String(item.brn ?? item.businessRegistrationNumber ?? '').trim(),
      taxId: String(item.taxId ?? item.tin ?? '').trim(),
      isActive: Boolean(item.isActive),
      logoUrl:
        String(item.logoUrl ?? item.logo ?? item.image ?? '').trim() || null,
      brandColor:
        String(item.brandColor ?? item.brand_color ?? '').trim() || null,
      imagePreviewOnPosScreen: Boolean(
        item.imagePreviewOnPosScreen ??
        item.image_preview_on_pos_screen ??
        true,
      ),
      serviceChargeEnabled: Boolean(
        item.serviceChargeEnabled ?? item.service_charge_enabled ?? false,
      ),
      serviceChargeType:
        (item.serviceChargeType as 'PERCENTAGE' | 'FIXED') || 'PERCENTAGE',
      serviceChargeValue:
        item.serviceChargeValue !== undefined
          ? Number(item.serviceChargeValue)
          : 0,
      defaultBillPrintType: normalizeDefaultBillPrintType(
        item.defaultBillPrintType,
      ),
    };
  });

  return mapped.map((restaurant) => ({
    ...restaurant,
    addressLine1: restaurant.addressLine1 || restaurant.address || '',
  }));
};

export const findSuperadminRestaurantById = (
  restaurants: SuperadminRestaurant[],
  restaurantId: string,
): SuperadminRestaurant | null => {
  const normalizedId = restaurantId.trim().toLowerCase();
  if (!normalizedId) return null;

  return (
    restaurants.find(
      (restaurant) =>
        restaurant.restaurantId.toLowerCase() === normalizedId ||
        restaurant.id.toLowerCase() === normalizedId,
    ) ?? null
  );
};

export const restaurantToEditForm = (
  restaurant: SuperadminRestaurant,
): SuperadminRestaurantEditForm => ({
  businessId: restaurant.restaurantId,
  displayName: restaurant.displayName,
  restaurantType: normalizeRestaurantType(restaurant.restaurantType),
  logoUrl: restaurant.logoUrl ?? '',
  addressLine1: restaurant.addressLine1,
  addressLine2: restaurant.addressLine2,
  city: restaurant.city,
  province: restaurant.province,
  postalCode: restaurant.postalCode,
  country: restaurant.country,
  mobileNumber: restaurant.mobileNumber,
  email: restaurant.email,
  website: restaurant.website,
  businessRegistrationNumber: restaurant.brn,
  taxId: restaurant.taxId,
  brandColor: restaurant.brandColor ?? '',
  imagePreviewOnPosScreen: restaurant.imagePreviewOnPosScreen ?? true,
  serviceChargeEnabled: restaurant.serviceChargeEnabled ?? false,
  serviceChargeType: restaurant.serviceChargeType || 'PERCENTAGE',
  serviceChargeValue: restaurant.serviceChargeValue ?? 0,
  defaultBillPrintType: restaurant.defaultBillPrintType ?? 'HARDCOPY',
  isActive: restaurant.isActive,
});

export const loadSuperadminRestaurantById = async (
  accessToken: string,
  restaurantId: string,
): Promise<SuperadminRestaurant | null> => {
  const rawData = await listRestaurants(accessToken);
  const restaurants = mapSuperadminRestaurantList(rawData);
  return findSuperadminRestaurantById(restaurants, restaurantId);
};
