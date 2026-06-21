export type AssetCategory = {
  id: string;
  restaurantId?: string;
  name: string;
  createdAt?: string;
  updatedAt?: string;
};

export type CreateAssetCategoryPayload = {
  name: string;
};

export type AssetLocation = {
  id: string;
  restaurantId?: string;
  name: string;
  createdAt?: string;
  updatedAt?: string;
};

export type AssetTransaction = {
  id: string;
  restaurantId?: string;
  assetItemId: string;
  type: string;
  quantityChanged: number;
  reason?: AssetTransactionReason;
  date?: string;
  handledBy?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type AssetTransactionPayload = {
  type: string;
  quantityChanged: number;
  reason?: AssetTransactionReason;
  date?: string;
  handledBy?: string;
  notes?: string;
};

export type AssetTransactionReason = "BROKEN" | "LOST" | "PURCHASED" | "RETURNED";

export type CreateAssetLocationPayload = {
  name: string;
};

export type AssetItem = {
  id: string;
  restaurantId?: string;
  sku?: string;
  name: string;
  categoryId: string;
  locationId: string;
  currentQuantity: number;
  createdAt?: string;
  updatedAt?: string;
  category?: AssetCategory;
  location?: AssetLocation;
  transactions?: AssetTransaction[];
};

export type CreateAssetItemPayload = {
  id?: string;
  sku: string;
  name: string;
  categoryId: string;
  locationId: string;
  currentQuantity: number;
};

export type UpdateAssetItemPayload = {
  name: string;
  categoryId: string;
  locationId: string;
};

export type CreateAssetTransactionPayload = AssetTransactionPayload;

export type UpdateAssetTransactionPayload = AssetTransactionPayload;
