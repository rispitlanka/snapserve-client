import { AUTH_API_BASE_URL } from '../auth/constants';
import type {
  CreatePettyCashEntryPayload,
  DeletePettyCashEntryResult,
  ListPettyCashEntriesScope,
  PettyCashEntry,
  PettyCashSummary,
  SetOpeningBalancePayload,
  UpdatePettyCashEntryPayload,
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

const getNumber = (
  obj: Record<string, unknown>,
  keys: string[],
): number | null => {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value);
      if (!Number.isNaN(parsed)) return parsed;
    }
  }
  return null;
};

const getListData = (body: unknown): unknown[] => {
  if (Array.isArray(body)) return body;
  if (!body || typeof body !== 'object') return [];

  const obj = body as Record<string, unknown>;
  const candidates = [obj.data, obj.items, obj.results, obj.entries];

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

const parseUnknownBody = async (response: Response): Promise<unknown> => {
  const text = await response.text();
  if (!text.trim()) return null;

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
};

const unwrapData = (body: unknown): Record<string, unknown> | null => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const obj = body as Record<string, unknown>;
  const inner = obj.data;
  if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
    return inner as Record<string, unknown>;
  }
  return obj;
};

const mapPettyCashSummary = (raw: unknown): PettyCashSummary | null => {
  const obj = unwrapData(raw);
  if (!obj) return null;

  const opening =
    getNumber(obj, ['openingAmount', 'openingBalance', 'opening', 'amount']) ??
    undefined;
  const running =
    getNumber(obj, [
      'runningBalance',
      'balance',
      'currentBalance',
      'running',
    ]) ?? undefined;

  let hasOpening: boolean | undefined;
  if (typeof obj.hasOpeningBalance === 'boolean') {
    hasOpening = obj.hasOpeningBalance;
  } else if (typeof obj.openingBalanceExists === 'boolean') {
    hasOpening = obj.openingBalanceExists;
  } else if (typeof obj.isOpeningBalanceSet === 'boolean') {
    hasOpening = obj.isOpeningBalanceSet;
  }

  const hasOpeningBalance: boolean =
    typeof hasOpening === 'boolean' ? hasOpening : (opening ?? 0) > 0;

  return {
    ...obj,
    openingAmount: opening ?? null,
    runningBalance: running ?? null,
    hasOpeningBalance,
  };
};

const mapPettyCashEntry = (raw: unknown): PettyCashEntry | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const obj = raw as Record<string, unknown>;
  const id = getString(obj, ['id', '_id', 'entryId', 'entry_id']);
  if (!id) return null;

  return { ...obj, id } as PettyCashEntry;
};

const mapMutationResultEntry = (body: unknown): PettyCashEntry | null => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return mapPettyCashEntry(body);
  }

  const obj = body as Record<string, unknown>;
  const source = obj.data ?? obj.item ?? obj.result ?? obj.entry ?? body;
  return mapPettyCashEntry(source);
};

/** POST /petty-cash/opening-balance — one-time opening float per register. */
export const setPettyCashOpeningBalance = async (
  accessToken: string,
  payload: SetOpeningBalancePayload,
): Promise<void> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/petty-cash/opening-balance`,
    {
      method: 'POST',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to set opening balance.'),
    );
  }
};

/** GET /petty-cash/registers/{registerId}/summary */
export const getPettyCashSummary = async (
  accessToken: string,
  registerId: string,
): Promise<PettyCashSummary | null> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/petty-cash/registers/${encodeURIComponent(registerId)}/summary`,
    {
      method: 'GET',
      headers: getAuthHeaders(accessToken),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to load petty cash summary.'),
    );
  }

  const body = await parseUnknownBody(response);
  return mapPettyCashSummary(body);
};

/** POST /petty-cash/entries */
export const createPettyCashEntry = async (
  accessToken: string,
  payload: CreatePettyCashEntryPayload,
): Promise<PettyCashEntry> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/petty-cash/entries`,
    {
      method: 'POST',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to create petty cash entry.'),
    );
  }

  const body = await parseUnknownBody(response);
  const mapped = mapMutationResultEntry(body);
  if (!mapped) {
    throw new Error('Unexpected create petty cash entry response.');
  }

  return mapped;
};

/** GET /petty-cash/registers/{registerId}/entries */
export const listPettyCashEntries = async (
  accessToken: string,
  registerId: string,
  scope: ListPettyCashEntriesScope = 'current',
): Promise<PettyCashEntry[]> => {
  const params = new URLSearchParams();
  if (scope) params.set('scope', scope);

  const query = params.toString();
  const url = `${AUTH_API_BASE_URL}/petty-cash/registers/${encodeURIComponent(registerId)}/entries${
    query ? `?${query}` : ''
  }`;

  const response = await makeRequest(url, {
    method: 'GET',
    headers: getAuthHeaders(accessToken),
  });

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to load petty cash entries.'),
    );
  }

  const body = (await response.json()) as unknown;
  const list = getListData(body);
  return list
    .map(mapPettyCashEntry)
    .filter((row): row is PettyCashEntry => row !== null);
};

/** PATCH /petty-cash/entries/{id} */
export const updatePettyCashEntry = async (
  accessToken: string,
  entryId: string,
  payload: UpdatePettyCashEntryPayload,
): Promise<PettyCashEntry> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/petty-cash/entries/${encodeURIComponent(entryId)}`,
    {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to update petty cash entry.'),
    );
  }

  const body = await parseUnknownBody(response);
  const mapped = mapMutationResultEntry(body);
  if (!mapped) {
    throw new Error('Unexpected update petty cash entry response.');
  }

  return mapped;
};

/** DELETE /petty-cash/entries/{id} */
export const deletePettyCashEntry = async (
  accessToken: string,
  entryId: string,
): Promise<DeletePettyCashEntryResult> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/petty-cash/entries/${encodeURIComponent(entryId)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(accessToken),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to delete petty cash entry.'),
    );
  }

  const body = await parseUnknownBody(response);
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const obj = body as Record<string, unknown>;
    return {
      success: true,
      message: getString(
        obj,
        ['message', 'detail'],
        'Petty cash entry deleted.',
      ),
    };
  }

  return {
    success: true,
    message: 'Petty cash entry deleted.',
  };
};
