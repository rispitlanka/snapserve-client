import { getAuthSession, type RestaurantTable, type Staff } from '@/lib/auth';
import { isDefaultVariantName } from '@/lib/menu/constants';
import type { PosTable, WaiterOption } from '../state/pos.types';
import type {
  CustomerChoice,
  MenuItem,
  MenuItemAddon,
  MenuItemVariant,
} from '../types';

const textField = (row: Record<string, unknown>, keys: string[]): string => {
  for (const key of keys) {
    const v = row[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  }
  return '';
};

const numberField = (row: Record<string, unknown>, keys: string[]): number => {
  for (const key of keys) {
    const v = row[key];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim()) {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
    }
  }
  return 0;
};

const boolField = (
  row: Record<string, unknown>,
  keys: string[],
  fallback = true,
): boolean => {
  for (const key of keys) {
    const v = row[key];
    if (typeof v === 'boolean') return v;
    if (v === 1 || v === '1' || v === 'true') return true;
    if (v === 0 || v === '0' || v === 'false') return false;
  }
  return fallback;
};

const sellingPriceFromRow = (row: Record<string, unknown>): number => {
  const direct = numberField(row, [
    'sellingPrice',
    'selling_price',
    'price',
    'salePrice',
    'menuPrice',
    'menu_price',
  ]);
  if (direct > 0) return direct;

  const variantsRaw = row.varients ?? row.variants;
  if (Array.isArray(variantsRaw) && variantsRaw.length > 0) {
    const first = variantsRaw[0];
    if (first && typeof first === 'object' && !Array.isArray(first)) {
      const variantPrice = numberField(first as Record<string, unknown>, [
        'varientPrice',
        'variantPrice',
        'price',
      ]);
      if (variantPrice > 0) return variantPrice;
    }
  }
  return numberField(row, ['cost', 'baseCost']);
};

const normalizeVariants = (row: Record<string, unknown>): MenuItemVariant[] => {
  const raw = row.varients ?? row.variants;
  if (!Array.isArray(raw)) return [];
  const variants = raw
    .filter(
      (entry): entry is Record<string, unknown> =>
        typeof entry === 'object' && entry !== null && !Array.isArray(entry),
    )
    .map((entry, index) => {
      const id =
        textField(entry, ['id', 'variantId', 'varientId']) ||
        `variant-${index + 1}`;
      const nestedVariant =
        entry.variant &&
        typeof entry.variant === 'object' &&
        !Array.isArray(entry.variant)
          ? (entry.variant as Record<string, unknown>)
          : null;
      const name =
        textField(entry, ['name', 'variantName', 'varientName']) ||
        (nestedVariant
          ? textField(nestedVariant, ['name', 'variantName', 'varientName'])
          : '') ||
        id;
      const price = numberField(entry, [
        'varientPrice',
        'variantPrice',
        'price',
        'sellingPrice',
      ]);
      const isDefault =
        boolField(entry, ['isDefault', 'default', 'is_default'], false) ||
        isDefaultVariantName(name);
      const isActive = boolField(
        entry,
        ['status', 'active', 'isActive', 'is_active'],
        true,
      );
      return { id, name, price, isDefault, isActive };
    })
    .filter((variant) => variant.isActive);
  const hasDefault = variants.some((variant) => variant.isDefault);
  return variants.map((variant, index, all) => ({
    id: variant.id,
    name: variant.name,
    price: variant.price,
    isDefault: hasDefault
      ? variant.isDefault
      : index === 0 || all.length === 1,
  }));
};

const normalizeAddons = (row: Record<string, unknown>): MenuItemAddon[] => {
  const raw = row.addons ?? row.addOns ?? row.add_on;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (entry): entry is Record<string, unknown> =>
        typeof entry === 'object' && entry !== null && !Array.isArray(entry),
    )
    .map((entry, index) => {
      const nestedAddon =
        entry.addon &&
        typeof entry.addon === 'object' &&
        !Array.isArray(entry.addon)
          ? (entry.addon as Record<string, unknown>)
          : null;
      const relationObj =
        entry.menuAddon &&
        typeof entry.menuAddon === 'object' &&
        !Array.isArray(entry.menuAddon)
          ? (entry.menuAddon as Record<string, unknown>)
          : null;
      const id =
        (nestedAddon
          ? textField(nestedAddon, ['id', 'addonId', 'addon_id'])
          : '') ||
        (relationObj
          ? textField(relationObj, ['addonId', 'addonsId', 'addon_id'])
          : '') ||
        textField(entry, [
          'addonId',
          'addonsId',
          'addon_id',
          'masterAddonId',
          'baseAddonId',
        ]) ||
        textField(entry, ['id']) ||
        `addon-${index + 1}`;
      const name =
        textField(entry, ['name', 'addonName']) ||
        (nestedAddon ? textField(nestedAddon, ['name', 'addonName']) : '') ||
        id;
      return {
        id,
        name,
        price: numberField(entry, [
          'addonsPrice',
          'addonPrice',
          'price',
          'sellingPrice',
        ]),
      };
    });
};

export const normalizePosMenuItems = (rawRows: unknown[]): MenuItem[] =>
  rawRows
    .filter(
      (row): row is Record<string, unknown> =>
        typeof row === 'object' && row !== null && !Array.isArray(row),
    )
    .map((row, idx) => {
      const id =
        textField(row, ['id', 'menuItemId', 'itemId']) || `menu-${idx + 1}`;
      const name =
        textField(row, ['name', 'title', 'itemName', 'menuItemName']) ||
        `Item ${idx + 1}`;
      let category = textField(row, ['categoryName', 'category', 'groupName']);
      let categoryIconUrl = textField(row, ['categoryIconUrl', 'categoryIcon']);
      if (
        row.category &&
        typeof row.category === 'object' &&
        !Array.isArray(row.category)
      ) {
        const nestedCategory = row.category as Record<string, unknown>;
        if (!category) {
          category = textField(nestedCategory, ['name', 'categoryName']);
        }
        if (!categoryIconUrl) {
          categoryIconUrl = textField(nestedCategory, [
            'iconUrl',
            'icon',
            'imageUrl',
          ]);
        }
      }
      const isActive = boolField(row, ['status', 'active', 'isActive'], true);
      const kotEnabled = boolField(row, ['kotEnabled', 'kot_enabled'], true);
      const variants = normalizeVariants(row);
      const addons = normalizeAddons(row);
      const defaultVariant = variants.find((variant) => variant.isDefault);
      return {
        id,
        name,
        category: category || 'Uncategorized',
        categoryIconUrl: categoryIconUrl || undefined,
        price: defaultVariant?.price || sellingPriceFromRow(row),
        imageUrl: textField(row, ['menuImage', 'image', 'imageUrl', 'photo']),
        variants,
        addons,
        kotEnabled,
        _active: isActive,
      };
    })
    .filter(
      (item) => (item as MenuItem & { _active?: boolean })._active !== false,
    )
    .map((item) => {
      const { _active, ...clean } = item as MenuItem & { _active?: boolean };
      void _active;
      return clean;
    });

export const normalizePosCustomers = (rawRows: unknown[]): CustomerChoice[] =>
  rawRows
    .filter(
      (row): row is Record<string, unknown> =>
        typeof row === 'object' && row !== null && !Array.isArray(row),
    )
    .map((row, idx) => {
      const id =
        textField(row, ['id', '_id', 'customerId', 'customer_id']) ||
        `customer-${idx + 1}`;
      const name =
        textField(row, ['name', 'customerName', 'displayName']) ||
        textField(row, ['mobileNumber', 'phone', 'contactNumber']) ||
        'Unnamed Customer';
      const mobileNumber =
        textField(row, ['mobileNumber', 'phone', 'contactNumber', 'mobile']) ||
        'No mobile';
      const address = textField(row, [
        'address',
        'deliveryAddress',
        'streetAddress',
        'location',
      ]);
      const loyaltyRaw =
        row.loyaltyPoints ?? row.pointsBalance ?? row.loyalty_points;
      const loyaltyPoints =
        typeof loyaltyRaw === 'number' && Number.isFinite(loyaltyRaw)
          ? Math.max(0, loyaltyRaw)
          : typeof loyaltyRaw === 'string' &&
              loyaltyRaw.trim() &&
              Number.isFinite(Number(loyaltyRaw))
            ? Math.max(0, Number(loyaltyRaw))
            : undefined;
      return {
        id,
        name,
        mobileNumber,
        address,
        ...(loyaltyPoints != null ? { loyaltyPoints } : {}),
      };
    });

export const mapRestaurantTables = (
  restaurantTables: RestaurantTable[],
): PosTable[] =>
  restaurantTables.map((table) => ({
    id: table.id,
    name: table.name,
    status: table.isActive ? 'AVAILABLE' : 'INACTIVE',
  }));

export const normalizePosWaiters = (
  staffRows: Staff[],
  restaurantId: string,
): WaiterOption[] => {
  const scopedRestaurantId = restaurantId.trim().toLowerCase();
  const waiters = staffRows
    .filter((staff) => {
      const role = staff.role.trim().toUpperCase();
      const rowRestaurantId = staff.restaurantId.trim().toLowerCase();
      return (
        role === 'WAITER' &&
        staff.isActive &&
        rowRestaurantId === scopedRestaurantId
      );
    })
    .map((staff) => ({ id: staff.id.trim(), name: staff.name.trim() }))
    .filter((staff) => Boolean(staff.id && staff.name));
  return waiters.filter(
    (staff, idx, arr) =>
      arr.findIndex((entry) => entry.id === staff.id) === idx,
  );
};

export const getSessionUserId = (): string => {
  const session = getAuthSession() as unknown;
  if (!session || typeof session !== 'object') return '';
  const root = session as Record<string, unknown>;
  const user =
    root.user && typeof root.user === 'object'
      ? (root.user as Record<string, unknown>)
      : {};
  return (
    textField(user, ['id', 'userId', '_id']) ||
    textField(root, ['userId', 'id', '_id']) ||
    ''
  );
};
