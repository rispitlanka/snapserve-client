/** Values accepted by POST/PATCH /restaurants (backend enum). */
export const RESTAURANT_TYPE_OPTIONS = [
  { value: 'FOOD_STALL', label: 'Food Stall' },
  { value: 'CASUAL_DINING', label: 'Casual Dining' },
  { value: 'FINE_DINING', label: 'Fine Dining' },
  { value: 'CAFE', label: 'Café' },
] as const;

export type RestaurantTypeValue =
  (typeof RESTAURANT_TYPE_OPTIONS)[number]['value'];

const BACKEND_RESTAURANT_TYPES = new Set<string>(
  RESTAURANT_TYPE_OPTIONS.map((option) => option.value),
);

/** Maps removed client-only / legacy enum values to a valid backend type. */
const LEGACY_RESTAURANT_TYPE_TO_BACKEND: Record<string, RestaurantTypeValue> = {
  FAST_FOOD: 'CASUAL_DINING',
  BAKERY: 'CAFE',
  BAR_AND_GRILL: 'CASUAL_DINING',
  FOOD_COURT: 'FOOD_STALL',
};

const LABEL_ALIASES: Record<string, RestaurantTypeValue> = {
  'FOOD STALL': 'FOOD_STALL',
  'CASUAL DINING': 'CASUAL_DINING',
  'FINE DINING': 'FINE_DINING',
  CAFE: 'CAFE',
  CAFÉ: 'CAFE',
  'FAST FOOD': 'CASUAL_DINING',
  BAKERY: 'CAFE',
  'BAR AND GRILL': 'CASUAL_DINING',
  'BAR & GRILL': 'CASUAL_DINING',
  'FOOD COURT': 'FOOD_STALL',
};

export const normalizeRestaurantType = (value: string): RestaurantTypeValue => {
  const raw = value.trim().toUpperCase();
  if (!raw) return 'FOOD_STALL';

  if (BACKEND_RESTAURANT_TYPES.has(raw)) {
    return raw as RestaurantTypeValue;
  }

  if (LEGACY_RESTAURANT_TYPE_TO_BACKEND[raw]) {
    return LEGACY_RESTAURANT_TYPE_TO_BACKEND[raw];
  }

  if (LABEL_ALIASES[raw]) {
    return LABEL_ALIASES[raw];
  }

  const labelUpper = value.trim().toUpperCase();
  const byLabel = RESTAURANT_TYPE_OPTIONS.find(
    (option) => option.label.toUpperCase() === labelUpper,
  );
  if (byLabel) return byLabel.value;

  if (LABEL_ALIASES[labelUpper]) {
    return LABEL_ALIASES[labelUpper];
  }

  return 'FOOD_STALL';
};

const LEGACY_DISPLAY_LABELS: Record<string, string> = {
  FAST_FOOD: 'Fast Food',
  BAKERY: 'Bakery',
  BAR_AND_GRILL: 'Bar & Grill',
  FOOD_COURT: 'Food Court',
};

export const getRestaurantTypeLabel = (value: string): string => {
  const raw = value.trim().toUpperCase();
  const match = RESTAURANT_TYPE_OPTIONS.find((option) => option.value === raw);
  if (match) return match.label;

  if (LEGACY_DISPLAY_LABELS[raw]) return LEGACY_DISPLAY_LABELS[raw];

  return value
    .trim()
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

/** Website is optional; when provided, must be a valid http(s) URL. */
export const isValidOptionalWebsite = (value: string): boolean => {
  const trimmed = value.trim();
  if (!trimmed) return true;

  try {
    const withProtocol = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    new URL(withProtocol);
    return true;
  } catch {
    return false;
  }
};

export const WEBSITE_VALIDATION_MESSAGE =
  'Please enter a valid website URL (e.g. https://example.com).';

export const LOGO_URL_VALIDATION_MESSAGE =
  'Logo URL must be a valid http/https URL (e.g. https://example.com/logo.png).';

/** Normalizes a non-empty URL for API (adds https:// when missing). */
export const normalizeUrlForApi = (value: string): string => {
  const trimmed = value.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
};

/**
 * Full save: empty → `null` (clear field). Non-empty → normalized URL.
 * Backend rejects `""` for @IsUrl() optional fields.
 */
export const resolveOptionalUrlForSave = (
  value: string | null | undefined,
): string | null => {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return null;
  return normalizeUrlForApi(trimmed);
};

/**
 * Partial update (e.g. active toggle): omit empty/invalid URLs so `""` is never sent.
 */
export const optionalUrlForPatch = (
  value: string | null | undefined,
): string | undefined => {
  const trimmed = (value ?? '').trim();
  if (!trimmed || !isValidOptionalWebsite(trimmed)) return undefined;
  return normalizeUrlForApi(trimmed);
};
