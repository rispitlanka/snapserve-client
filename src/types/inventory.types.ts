export type InventoryCategory = {
  id: string;
  restaurantId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
};

export type InventorySubCategory = {
  id: string;
  restaurantId: string;
  categoryId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  category?: InventoryCategory;
};

export type InventoryBrand = {
  id: string;
  restaurantId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
};

export type InventoryItem = {
  id: string;
  restaurantId: string;
  sku: string | null;
  name: string;
  categoryId: string;
  subCategoryId: string;
  brandId: string;
  unit: string;
  currentStock: string;
  alertEnabled?: boolean;
  minStock?: number;
  /** Latest unit purchase / “current” price from the API (`currentPrice`, `lastPurchasePrice`, etc.). */
  lastPurchasePrice?: string;
  expiryDate: string;
  createdAt: string;
  updatedAt: string;
  category?: InventoryCategory;
  subCategory?: InventorySubCategory;
  brand?: InventoryBrand;
};

export type InventoryItemHistoryEntry = {
  id?: string;
  itemId?: string;
  date: string;
  description: string;
  qty: string;
  endingStock: string;
  createdAt?: string;
  updatedAt?: string;
};

export type CreateInventoryCategoryPayload = {
  name: string;
};

export type CreateInventorySubCategoryPayload = {
  categoryId: string;
  name: string;
};

export type CreateInventoryBrandPayload = {
  name: string;
};

export type CreateInventoryItemPayload = {
  id?: string;
  sku: string;
  name: string;
  categoryId?: string;
  subCategoryId?: string;
  brandId?: string;
  unit: string;
  alertEnabled?: boolean;
  minStock?: number;
  expiryDate?: string;
};

/** POST body for `POST /inventory/items/:id/adjust-stock`. */
export type UpdateInventoryItemStockPayload = {
  /** Quantity to add or deduct. */
  count: number;
  /** ADD increases stock. DEDUCT decreases it. */
  direction: 'ADD' | 'DEDUCT';
  /** Required; backend typically enforces a minimum length (e.g. 2 characters). */
  reason: string;
};
