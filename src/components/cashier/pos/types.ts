export type MenuRecord = Record<string, unknown>;
export type CustomerRecord = Record<string, unknown>;

export interface MenuItem {
  id: string;
  name: string;
  category: string;
  categoryIconUrl?: string;
  price: number;
  imageUrl?: string;
  variants?: MenuItemVariant[];
  addons?: MenuItemAddon[];
  /** When false, line is excluded from KOT print (from menu item config). */
  kotEnabled?: boolean;
}

export interface MenuItemVariant {
  id: string;
  name: string;
  price: number;
  isDefault?: boolean;
}

export interface MenuItemAddon {
  id: string;
  name: string;
  price: number;
}

export type ItemDiscountType = 'PERCENT' | 'AMOUNT';

export interface OrderItem extends MenuItem {
  lineId: string;
  menuItemId: string;
  variantId?: string;
  variantName?: string;
  addons?: MenuItemAddon[];
  quantity: number;
  itemDiscountType?: ItemDiscountType;
  itemDiscountPercent?: number;
  /** Fixed amount per discounted unit (not the line total). */
  itemDiscountAmount?: number;
  /** How many units of this line receive the fixed amount discount. */
  itemDiscountQuantity?: number;
  notes?: string;
  /** Backend order line UUID — required for KOT print after draft sync (Phase 0 contract). */
  serverOrderLineId?: string;
  /** True after PATCH .../kot/print includes this line. */
  kotPrinted?: boolean;
  /** From menu item at add-to-cart time; server may also filter on print. */
  kotEnabled?: boolean;
}

export interface CustomerChoice {
  id: string;
  name: string;
  mobileNumber: string;
  address?: string;
  loyaltyPoints?: number;
}
