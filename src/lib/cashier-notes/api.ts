import { AUTH_API_BASE_URL } from '../auth/constants';
import type {
  CashierNote,
  CreateCashierNotePayload,
  DeleteCashierNoteResult,
  UpdateCashierNotePayload,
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
  const candidates = [obj.data, obj.items, obj.results, obj.notes];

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

const mapCashierNote = (raw: unknown): CashierNote | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const obj = raw as Record<string, unknown>;
  const id = getString(obj, ['id', '_id', 'noteId', 'note_id']);
  if (!id) return null;

  return {
    ...obj,
    id,
    restaurantId:
      getString(obj, ['restaurantId', 'restaurant_id']) || undefined,
    createdByUserId:
      getString(obj, ['createdByUserId', 'created_by_user_id']) || undefined,
    title: getString(obj, ['title']) || undefined,
    content: getString(obj, ['content', 'body', 'note']) || undefined,
    createdAt: getString(obj, ['createdAt', 'created_at']) || undefined,
    updatedAt: getString(obj, ['updatedAt', 'updated_at']) || undefined,
  };
};

const mapMutationResultNote = (body: unknown): CashierNote | null => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return mapCashierNote(body);
  }

  const obj = body as Record<string, unknown>;
  const source = obj.data ?? obj.item ?? obj.result ?? obj.note ?? body;
  return mapCashierNote(source);
};

/** GET /cashier-notes — list notes for this restaurant. */
export const listCashierNotes = async (
  accessToken: string,
): Promise<CashierNote[]> => {
  const response = await makeRequest(`${AUTH_API_BASE_URL}/cashier-notes`, {
    method: 'GET',
    headers: getAuthHeaders(accessToken),
  });

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to load cashier notes.'),
    );
  }

  const body = (await response.json()) as unknown;
  const list = getListData(body);
  return list
    .map(mapCashierNote)
    .filter((row): row is CashierNote => row !== null);
};

/** GET /cashier-notes/{id} — fetch a single note. */
export const getCashierNote = async (
  accessToken: string,
  noteId: string,
): Promise<CashierNote> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/cashier-notes/${encodeURIComponent(noteId)}`,
    {
      method: 'GET',
      headers: getAuthHeaders(accessToken),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to load cashier note.'),
    );
  }

  const body = await parseUnknownBody(response);
  const mapped = mapMutationResultNote(body);
  if (!mapped) {
    throw new Error('Unexpected get cashier note response.');
  }

  return mapped;
};

/** POST /cashier-notes — create a note. */
export const createCashierNote = async (
  accessToken: string,
  payload: CreateCashierNotePayload,
): Promise<CashierNote> => {
  const response = await makeRequest(`${AUTH_API_BASE_URL}/cashier-notes`, {
    method: 'POST',
    headers: getAuthHeaders(accessToken),
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to create cashier note.'),
    );
  }

  const body = await parseUnknownBody(response);
  const mapped = mapMutationResultNote(body);
  if (!mapped) {
    throw new Error('Unexpected create cashier note response.');
  }

  return mapped;
};

/** PATCH /cashier-notes/{id} — update a note. */
export const updateCashierNote = async (
  accessToken: string,
  noteId: string,
  payload: UpdateCashierNotePayload,
): Promise<CashierNote> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/cashier-notes/${encodeURIComponent(noteId)}`,
    {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to update cashier note.'),
    );
  }

  const body = await parseUnknownBody(response);
  const mapped = mapMutationResultNote(body);
  if (!mapped) {
    throw new Error('Unexpected update cashier note response.');
  }

  return mapped;
};

/** DELETE /cashier-notes/{id} — remove a note. */
export const deleteCashierNote = async (
  accessToken: string,
  noteId: string,
): Promise<DeleteCashierNoteResult> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/cashier-notes/${encodeURIComponent(noteId)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(accessToken),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to delete cashier note.'),
    );
  }

  const body = await parseUnknownBody(response);
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const obj = body as Record<string, unknown>;
    return {
      success: obj.success === false ? false : true,
      message: getString(
        obj,
        ['message', 'detail'],
        'Cashier note deleted successfully.',
      ),
    };
  }

  return {
    success: true,
    message: 'Cashier note deleted successfully.',
  };
};
