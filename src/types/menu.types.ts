export type MenuType = 'DINEIN' | 'TAKE_AWAY';

export type MenuIngredientPayload = {
  ingredientId: string;
  quantity: number;
  unit: string;
};

export type MenuAddonPricePayload = {
  id: string;
  addonsPrice: number;
};

export type MenuVariantPricePayload = {
  id: string;
  varientPrice: number;
  /** When false, this size is hidden on the POS. */
  status: boolean;
};

export type CreateMenuItemPayload = {
  id?: string;
  sku: string;
  name: string;
  categoryId: string;
  menuType: MenuType[];
  kotEnabled: boolean;
  cost: number;
  menuImage?: string;
  varients?: MenuVariantPricePayload[];
  addons?: MenuAddonPricePayload[];
  status: boolean;
};

export type UpdateMenuItemPayload = Partial<
  Omit<CreateMenuItemPayload, 'id' | 'sku'>
>;

export type UpsertMenuCategoryPayload = {
  name: string;
  status: boolean;
  iconUrl?: string | null;
};

export type CreateMenuVariantPayload = {
  variantCategory: string;
  name: string;
};

export type UpdateMenuVariantPayload = Partial<CreateMenuVariantPayload>;

export type CreateMenuAddonPayload = {
  name: string;
};

export type UpdateMenuAddonPayload = Partial<CreateMenuAddonPayload>;
