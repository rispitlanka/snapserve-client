import type {
  AssetCategory,
  AssetItem,
  AssetLocation,
  AssetTransaction,
  AssetTransactionReason,
  CreateAssetCategoryPayload,
  CreateAssetItemPayload,
  CreateAssetLocationPayload,
  CreateAssetTransactionPayload,
  UpdateAssetItemPayload,
  UpdateAssetTransactionPayload,
} from '@/types/assets.types';
import { AUTH_API_BASE_URL } from '../auth/constants';

const getAuthHeaders = (accessToken?: string) => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  return headers;
};

const getString = (
  obj: Record<string, unknown>,
  keys: string[],
  fallback = '',
) => {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'string' && value.trim()) return value;
    if (typeof value === 'number' && Number.isFinite(value))
      return String(value);
  }
  return fallback;
};

const getListData = (body: unknown): unknown[] => {
  if (Array.isArray(body)) return body;
  if (!body || typeof body !== 'object') return [];
  const obj = body as Record<string, unknown>;
  const candidates = [
    obj.data,
    obj.items,
    obj.results,
    obj.categories,
    obj.assetCategories,
    obj.locations,
    obj.assetLocations,
    obj.assetItems,
    obj.assets,
    obj.transactions,
    obj.assetTransactions,
  ];
  for (const candidate of candidates)
    if (Array.isArray(candidate)) return candidate as unknown[];
  return [];
};

const getNumber = (
  obj: Record<string, unknown>,
  keys: string[],
  fallback = 0,
) => {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return fallback;
};

const parseApiError = async (response: Response, fallbackMessage: string) => {
  try {
    const contentType = response.headers.get('Content-Type') || '';
    if (contentType.includes('application/json')) {
      const body = (await response.json()) as Record<string, unknown>;
      const rawMessage = body.message;
      if (Array.isArray(rawMessage))
        return rawMessage
          .filter((m): m is string => typeof m === 'string')
          .join(', ');
      if (typeof rawMessage === 'string' && rawMessage.trim())
        return rawMessage;
      const message = getString(body, ['error', 'detail']);
      if (message) return message;
    } else {
      const text = (await response.text()).trim();
      if (text) return text;
    }
  } catch {}
  return fallbackMessage;
};

const makeRequest = async (
  url: string,
  options: RequestInit,
): Promise<Response> => {
  try {
    return await fetch(url, { ...options, credentials: 'omit' });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(
        `Unable to reach the API (${url}). Check NEXT_PUBLIC_API_URL and backend CORS configuration.`,
      );
    }
    throw new Error(
      error instanceof Error ? error.message : 'Network request failed.',
    );
  }
};

const mapAssetCategory = (raw: unknown): AssetCategory | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = getString(obj, ['id', '_id', 'categoryId', 'category_id']);
  const restaurantId = getString(obj, [
    'restaurantId',
    'restaurant_id',
    'businessId',
    'business_id',
  ]);
  const name = getString(obj, ['name', 'categoryName', 'category_name']);
  if (!id || !name) return null;
  return {
    id,
    restaurantId,
    name,
    createdAt: getString(obj, ['createdAt', 'created_at']),
    updatedAt: getString(obj, ['updatedAt', 'updated_at']),
  };
};

const mapAssetLocation = (raw: unknown): AssetLocation | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = getString(obj, ['id', '_id', 'locationId', 'location_id']);
  const restaurantId = getString(obj, [
    'restaurantId',
    'restaurant_id',
    'businessId',
    'business_id',
  ]);
  const name = getString(obj, ['name', 'locationName', 'location_name']);
  if (!id || !name) return null;
  return {
    id,
    restaurantId,
    name,
    createdAt: getString(obj, ['createdAt', 'created_at']),
    updatedAt: getString(obj, ['updatedAt', 'updated_at']),
  };
};

const mapAssetTransaction = (raw: unknown): AssetTransaction | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = getString(obj, ['id', '_id', 'transactionId', 'transaction_id']);
  const assetItemId = getString(obj, [
    'assetItemId',
    'asset_item_id',
    'itemId',
    'item_id',
  ]);
  const type = getString(obj, ['type', 'transactionType', 'transaction_type']);
  if (!id || !assetItemId || !type) return null;

  return {
    id,
    restaurantId: getString(obj, [
      'restaurantId',
      'restaurant_id',
      'businessId',
      'business_id',
    ]),
    assetItemId,
    type,
    quantityChanged: getNumber(obj, [
      'quantityChanged',
      'quantity_changed',
      'amount',
    ]),
    // Normalize reason: only accept the known enum values, otherwise undefined
    reason: (() => {
      const raw = getString(obj, ['reason']);
      const allowed = ['BROKEN', 'LOST', 'PURCHASED', 'RETURNED'];
      return raw && allowed.includes(raw)
        ? (raw as AssetTransactionReason)
        : undefined;
    })(),
    date: getString(obj, ['date', 'transactionDate', 'transaction_date']),
    handledBy: getString(obj, ['handledBy', 'handled_by']),
    notes: getString(obj, ['notes']),
    createdAt: getString(obj, ['createdAt', 'created_at']),
    updatedAt: getString(obj, ['updatedAt', 'updated_at']),
  };
};

const mapAssetItem = (raw: unknown): AssetItem | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = getString(obj, ['id', '_id', 'itemId', 'item_id']);
  const restaurantId = getString(obj, [
    'restaurantId',
    'restaurant_id',
    'businessId',
    'business_id',
  ]);
  const name = getString(obj, ['name', 'itemName', 'item_name']);
  const sku = getString(obj, ['sku', 'itemSku', 'item_sku']) || undefined;

  const category =
    mapAssetCategory(
      obj.category ?? obj.assetCategory ?? obj.asset_category ?? null,
    ) ?? undefined;
  const location =
    mapAssetLocation(
      obj.location ?? obj.assetLocation ?? obj.asset_location ?? null,
    ) ?? undefined;

  const categoryId =
    getString(obj, ['categoryId', 'category_id']) || category?.id || '';
  const locationId =
    getString(obj, ['locationId', 'location_id']) || location?.id || '';

  if (!id || !name || !categoryId || !locationId) return null;

  const transactions = Array.isArray(obj.transactions)
    ? obj.transactions
        .map(mapAssetTransaction)
        .filter(
          (transaction): transaction is AssetTransaction =>
            transaction !== null,
        )
    : undefined;

  return {
    id,
    restaurantId,
    sku,
    name,
    categoryId,
    locationId,
    currentQuantity: getNumber(obj, [
      'currentQuantity',
      'current_quantity',
      'quantity',
    ]),
    createdAt: getString(obj, ['createdAt', 'created_at']),
    updatedAt: getString(obj, ['updatedAt', 'updated_at']),
    category,
    location,
    transactions,
  };
};

const getResourceData = async (response: Response, fallbackMessage: string) => {
  if (!response.ok)
    throw new Error(await parseApiError(response, fallbackMessage));
  return (await response.json()) as unknown;
};

export const listAssetCategories = async (
  accessToken: string,
): Promise<AssetCategory[]> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/asset-management/categories`,
    {
      method: 'GET',
      headers: getAuthHeaders(accessToken),
    },
  );

  const body = await getResourceData(
    response,
    'Failed to load asset categories.',
  );
  return getListData(body)
    .map(mapAssetCategory)
    .filter((c): c is AssetCategory => c !== null);
};

export const createAssetCategory = async (
  accessToken: string,
  payload: CreateAssetCategoryPayload,
): Promise<AssetCategory> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/asset-management/categories`,
    {
      method: 'POST',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  const body = await getResourceData(
    response,
    'Failed to create asset category.',
  );
  const candidate = (body as { data?: unknown })?.data ?? body;
  const mapped = mapAssetCategory(candidate) ?? mapAssetCategory(body);
  if (!mapped) throw new Error('Unexpected create asset category response.');
  return mapped;
};

export const deleteAssetCategory = async (
  accessToken: string,
  id: string,
): Promise<boolean> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/asset-management/categories/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(accessToken),
    },
  );

  // Some APIs return { success: true } while others return empty 204.
  if (response.status === 204) return true;
  const body = await getResourceData(
    response,
    'Failed to delete asset category.',
  );
  if (!body || typeof body !== 'object') return true;
  const obj = body as Record<string, unknown>;
  const success = obj.success;
  if (typeof success === 'boolean') return success;
  return true;
};

export const listAssetLocations = async (
  accessToken: string,
): Promise<AssetLocation[]> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/asset-management/locations`,
    {
      method: 'GET',
      headers: getAuthHeaders(accessToken),
    },
  );

  const body = await getResourceData(
    response,
    'Failed to load asset locations.',
  );
  return getListData(body)
    .map(mapAssetLocation)
    .filter((location): location is AssetLocation => location !== null);
};

export const createAssetLocation = async (
  accessToken: string,
  payload: CreateAssetLocationPayload,
): Promise<AssetLocation> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/asset-management/locations`,
    {
      method: 'POST',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  const body = await getResourceData(
    response,
    'Failed to create asset location.',
  );
  const candidate = (body as { data?: unknown })?.data ?? body;
  const mapped = mapAssetLocation(candidate) ?? mapAssetLocation(body);
  if (!mapped) throw new Error('Unexpected create asset location response.');
  return mapped;
};

export const deleteAssetLocation = async (
  accessToken: string,
  id: string,
): Promise<boolean> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/asset-management/locations/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(accessToken),
    },
  );

  if (response.status === 204) return true;
  const body = await getResourceData(
    response,
    'Failed to delete asset location.',
  );
  if (!body || typeof body !== 'object') return true;
  const obj = body as Record<string, unknown>;
  const success = obj.success;
  if (typeof success === 'boolean') return success;
  return true;
};

export const listAssetItems = async (
  accessToken: string,
): Promise<AssetItem[]> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/asset-management/items`,
    {
      method: 'GET',
      headers: getAuthHeaders(accessToken),
    },
  );

  const body = await getResourceData(response, 'Failed to load asset items.');
  return getListData(body)
    .map(mapAssetItem)
    .filter((item): item is AssetItem => item !== null);
};

export const createAssetItem = async (
  accessToken: string,
  payload: CreateAssetItemPayload,
): Promise<AssetItem> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/asset-management/items`,
    {
      method: 'POST',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  const body = await getResourceData(response, 'Failed to create asset item.');
  const candidate = (body as { data?: unknown })?.data ?? body;
  const mapped = mapAssetItem(candidate) ?? mapAssetItem(body);
  if (!mapped) throw new Error('Unexpected create asset item response.');
  return mapped;
};

export const getAssetItem = async (
  accessToken: string,
  id: string,
): Promise<AssetItem> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/asset-management/items/${encodeURIComponent(id)}`,
    {
      method: 'GET',
      headers: getAuthHeaders(accessToken),
    },
  );

  const body = await getResourceData(response, 'Failed to load asset item.');
  const candidate = (body as { data?: unknown })?.data ?? body;
  const mapped = mapAssetItem(candidate) ?? mapAssetItem(body);
  if (!mapped) throw new Error('Unexpected asset item detail response.');
  return mapped;
};

export const listAssetItemTransactions = async (
  accessToken: string,
  itemId: string,
): Promise<AssetTransaction[]> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/asset-management/items/${encodeURIComponent(itemId)}/transactions`,
    {
      method: 'GET',
      headers: getAuthHeaders(accessToken),
    },
  );

  const body = await getResourceData(
    response,
    'Failed to load asset item transactions.',
  );
  return getListData(body)
    .map(mapAssetTransaction)
    .filter(
      (transaction): transaction is AssetTransaction => transaction !== null,
    );
};

export const createAssetTransaction = async (
  accessToken: string,
  itemId: string,
  payload: CreateAssetTransactionPayload,
): Promise<AssetTransaction> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/asset-management/items/${encodeURIComponent(itemId)}/transactions`,
    {
      method: 'POST',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  const body = await getResourceData(
    response,
    'Failed to create asset transaction.',
  );
  const candidate = (body as { data?: unknown })?.data ?? body;
  const mapped = mapAssetTransaction(candidate) ?? mapAssetTransaction(body);
  if (!mapped) throw new Error('Unexpected create asset transaction response.');
  return mapped;
};

export const updateAssetTransaction = async (
  accessToken: string,
  id: string,
  payload: UpdateAssetTransactionPayload,
): Promise<AssetTransaction> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/asset-management/transactions/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  const body = await getResourceData(
    response,
    'Failed to update asset transaction.',
  );
  const candidate = (body as { data?: unknown })?.data ?? body;
  const mapped = mapAssetTransaction(candidate) ?? mapAssetTransaction(body);
  if (!mapped) throw new Error('Unexpected update asset transaction response.');
  return mapped;
};

export const deleteAssetTransaction = async (
  accessToken: string,
  id: string,
): Promise<boolean> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/asset-management/transactions/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(accessToken),
    },
  );

  if (response.status === 204) return true;
  const body = await getResourceData(
    response,
    'Failed to delete asset transaction.',
  );
  if (!body || typeof body !== 'object') return true;
  const obj = body as Record<string, unknown>;
  const success = obj.success;
  if (typeof success === 'boolean') return success;
  return true;
};

export const updateAssetItem = async (
  accessToken: string,
  id: string,
  payload: UpdateAssetItemPayload,
): Promise<AssetItem> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/asset-management/items/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  const body = await getResourceData(response, 'Failed to update asset item.');
  const candidate = (body as { data?: unknown })?.data ?? body;
  const mapped = mapAssetItem(candidate) ?? mapAssetItem(body);
  if (!mapped) throw new Error('Unexpected update asset item response.');
  return mapped;
};

export const deleteAssetItem = async (
  accessToken: string,
  id: string,
): Promise<boolean> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/asset-management/items/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(accessToken),
    },
  );

  if (response.status === 204) return true;
  const body = await getResourceData(response, 'Failed to delete asset item.');
  if (!body || typeof body !== 'object') return true;
  const obj = body as Record<string, unknown>;
  const success = obj.success;
  if (typeof success === 'boolean') return success;
  return true;
};
