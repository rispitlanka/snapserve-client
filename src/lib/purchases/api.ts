import { AUTH_API_BASE_URL } from '../auth/constants';
import type {
  CancelPurchaseReturnPayload,
  CreatePurchaseDraftPayload,
  CreatePurchasePayload,
  CreatePurchaseReturnPayload,
  CreditSettlementPayload,
  Purchase,
  PurchaseDraft,
  UpdatePurchaseDraftPayload,
} from './types';

const getAuthHeaders = (accessToken?: string) => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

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
  const candidates = [obj.data, obj.items, obj.results, obj.purchases];

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate;
  }

  return [];
};

const parseApiError = async (response: Response, fallbackMessage: string) => {
  try {
    const contentType = response.headers.get('Content-Type') || '';

    if (contentType.includes('application/json')) {
      const body = (await response.json()) as Record<string, unknown>;
      const rawMessage = body.message;
      if (Array.isArray(rawMessage)) {
        const messages = rawMessage.filter(
          (entry): entry is string => typeof entry === 'string',
        );
        if (messages.length > 0) {
          return messages.join(', ');
        }
      }

      if (typeof rawMessage === 'string' && rawMessage.trim()) {
        return rawMessage;
      }

      const message = getString(body, ['error', 'detail']);
      if (message) return message;
    } else {
      const text = (await response.text()).trim();
      if (text) return text;
    }
  } catch {
    // Fall through to fallback message.
  }

  return fallbackMessage;
};

const makeRequest = async (
  url: string,
  options: RequestInit,
): Promise<Response> => {
  try {
    return await fetch(url, {
      ...options,
      credentials: 'omit',
    });
  } catch (error) {
    const baseMessage =
      error instanceof Error && error.message
        ? error.message
        : 'Network request failed.';

    if (error instanceof TypeError) {
      throw new Error(
        `Unable to reach the API (${url}). Check NEXT_PUBLIC_API_URL and backend CORS configuration.`,
      );
    }

    throw new Error(baseMessage);
  }
};

const mapPurchase = (raw: unknown): Purchase | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const obj = raw as Record<string, unknown>;
  const id = getString(obj, ['id', '_id', 'purchaseId', 'purchase_id']);
  if (!id) return null;

  return { ...obj, id } as Purchase;
};

const mapPurchaseDraft = (raw: unknown): PurchaseDraft | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const obj = raw as Record<string, unknown>;
  const id = getString(obj, ['id', '_id', 'draftId', 'draft_id']);
  if (!id) return null;

  return { ...obj, id } as PurchaseDraft;
};

const parseResponseBody = async (response: Response): Promise<unknown> => {
  const text = await response.text();
  if (!text.trim()) return null;

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
};

/** GET /purchases — list all purchases for this restaurant. */
export const listPurchases = async (
  accessToken: string,
): Promise<Purchase[]> => {
  const response = await makeRequest(`${AUTH_API_BASE_URL}/purchases`, {
    method: 'GET',
    headers: getAuthHeaders(accessToken),
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to load purchases.'));
  }

  const body = (await response.json()) as unknown;
  const list = getListData(body);

  return list.map(mapPurchase).filter((row): row is Purchase => row !== null);
};

/** POST /purchases — create purchase with line items (restaurant admin). */
export const createPurchase = async (
  accessToken: string,
  payload: CreatePurchasePayload,
): Promise<unknown> => {
  const response = await makeRequest(`${AUTH_API_BASE_URL}/purchases`, {
    method: 'POST',
    headers: getAuthHeaders(accessToken),
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to create purchase.'),
    );
  }

  return parseResponseBody(response);
};

/** PATCH /purchases/{id}/credit-settlement — partial or full credit settlement. */
export const settlePurchaseCredit = async (
  accessToken: string,
  purchaseId: string,
  payload: CreditSettlementPayload,
): Promise<unknown> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/purchases/${encodeURIComponent(purchaseId)}/credit-settlement`,
    {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to settle purchase credit.'),
    );
  }

  return parseResponseBody(response);
};

/** POST /purchases/{id}/returns — send goods back to the supplier. */
export const createPurchaseReturn = async (
  accessToken: string,
  purchaseId: string,
  payload: CreatePurchaseReturnPayload,
): Promise<unknown> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/purchases/${encodeURIComponent(purchaseId)}/returns`,
    {
      method: 'POST',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to save purchase return.'),
    );
  }

  return parseResponseBody(response);
};

/** PATCH /purchases/returns/{returnId}/cancel — undo a purchase return. */
export const cancelPurchaseReturn = async (
  accessToken: string,
  returnId: string,
  payload: CancelPurchaseReturnPayload = {},
): Promise<unknown> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/purchases/returns/${encodeURIComponent(returnId)}/cancel`,
    {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to cancel purchase return.'),
    );
  }

  return parseResponseBody(response);
};

/** GET /purchases/drafts — list purchase drafts for this restaurant/admin. */
export const listPurchaseDrafts = async (
  accessToken: string,
): Promise<PurchaseDraft[]> => {
  const response = await makeRequest(`${AUTH_API_BASE_URL}/purchases/drafts`, {
    method: 'GET',
    headers: getAuthHeaders(accessToken),
  });

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to load purchase drafts.'),
    );
  }

  const body = (await response.json()) as unknown;
  const list = getListData(body);
  return list
    .map(mapPurchaseDraft)
    .filter((row): row is PurchaseDraft => row !== null);
};

/** POST /purchases/drafts — create a new purchase draft. */
export const createPurchaseDraft = async (
  accessToken: string,
  payload: CreatePurchaseDraftPayload = {},
): Promise<PurchaseDraft | null> => {
  const response = await makeRequest(`${AUTH_API_BASE_URL}/purchases/drafts`, {
    method: 'POST',
    headers: getAuthHeaders(accessToken),
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to create purchase draft.'),
    );
  }

  const body = await parseResponseBody(response);
  const mapped = mapPurchaseDraft(body);
  if (mapped) return mapped;

  if (Array.isArray(body)) {
    const firstMapped = body
      .map(mapPurchaseDraft)
      .find((entry): entry is PurchaseDraft => entry !== null);
    if (firstMapped) return firstMapped;
  }

  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const wrapped = (body as Record<string, unknown>).data;
    const wrappedMapped = mapPurchaseDraft(wrapped);
    if (wrappedMapped) return wrappedMapped;
  }

  return null;
};

/** GET /purchases/drafts/{id} — fetch one purchase draft by id. */
export const getPurchaseDraftById = async (
  accessToken: string,
  draftId: string,
): Promise<PurchaseDraft> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/purchases/drafts/${encodeURIComponent(draftId)}`,
    {
      method: 'GET',
      headers: getAuthHeaders(accessToken),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to load purchase draft.'),
    );
  }

  const body = (await response.json()) as unknown;
  const direct = mapPurchaseDraft(body);
  if (direct) return direct;

  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const wrapped = mapPurchaseDraft((body as Record<string, unknown>).data);
    if (wrapped) return wrapped;
  }

  throw new Error('Unexpected purchase draft response.');
};

/** PATCH /purchases/drafts/{id} — update an existing purchase draft. */
export const updatePurchaseDraft = async (
  accessToken: string,
  draftId: string,
  payload: UpdatePurchaseDraftPayload,
): Promise<PurchaseDraft> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/purchases/drafts/${encodeURIComponent(draftId)}`,
    {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to update purchase draft.'),
    );
  }

  const body = await parseResponseBody(response);
  const direct = mapPurchaseDraft(body);
  if (direct) return direct;

  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const wrapped = mapPurchaseDraft((body as Record<string, unknown>).data);
    if (wrapped) return wrapped;
  }

  throw new Error('Unexpected purchase draft response.');
};

/** DELETE /purchases/drafts/{id} — remove draft (no-op if route missing). */
export const deletePurchaseDraft = async (
  accessToken: string,
  draftId: string,
): Promise<void> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/purchases/drafts/${encodeURIComponent(draftId)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(accessToken),
    },
  );

  if (
    response.status === 404 ||
    response.status === 405 ||
    response.status === 204
  ) {
    return;
  }

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to delete purchase draft.'),
    );
  }
};

/** PATCH /purchases/drafts/{id}/post — post a draft and create purchase. */
export const postPurchaseDraft = async (
  accessToken: string,
  draftId: string,
): Promise<unknown> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/purchases/drafts/${encodeURIComponent(draftId)}/post`,
    {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to post purchase draft.'),
    );
  }

  return parseResponseBody(response);
};
