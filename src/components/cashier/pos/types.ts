export type MenuRecord = Record<string, unknown>;
export type CustomerRecord = Record<string, unknown>;

export interface MenuItem {
  id: string;
  name: string;
  category: string;
  price: number;
  imageUrl?: string;
  variants?: MenuItemVariant[];
  addons?: MenuItemAddon[];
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

export type ItemDiscountType = "PERCENT" | "AMOUNT";

export interface OrderItem extends MenuItem {
  lineId: string;
  menuItemId: string;
  variantId?: string;
  variantName?: string;
  addons?: MenuItemAddon[];
  quantity: number;
  itemDiscountType?: ItemDiscountType;
  itemDiscountPercent?: number;
  itemDiscountAmount?: number;
}

export interface CustomerChoice {
  id: string;
  name: string;
  mobileNumber: string;
  address?: string;
}
