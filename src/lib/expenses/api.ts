import { AUTH_API_BASE_URL } from '../auth/constants';
import type {
  CreateExpenseCategoryPayload,
  CreateExpensePayload,
  DeleteExpenseResult,
  Expense,
  ExpenseCategory,
  UpdateExpenseCategoryPayload,
  UpdateExpensePayload,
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
  const candidates = [obj.data, obj.items, obj.results, obj.expenses];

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

const mapExpense = (raw: unknown): Expense | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const obj = raw as Record<string, unknown>;
  const id = getString(obj, ['id', '_id', 'expenseId', 'expense_id']);
  if (!id) return null;

  return { ...obj, id } as Expense;
};

const mapMutationResultExpense = (body: unknown): Expense | null => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return mapExpense(body);
  }

  const obj = body as Record<string, unknown>;
  const source = obj.data ?? obj.item ?? obj.result ?? obj.expense ?? body;
  return mapExpense(source);
};

/** GET /expenses — list all expenses for this restaurant. */
export const listExpenses = async (accessToken: string): Promise<Expense[]> => {
  const response = await makeRequest(`${AUTH_API_BASE_URL}/expenses`, {
    method: 'GET',
    headers: getAuthHeaders(accessToken),
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to load expenses.'));
  }

  const body = (await response.json()) as unknown;
  const list = getListData(body);
  return list.map(mapExpense).filter((row): row is Expense => row !== null);
};

/** POST /expenses — create new expense row. */
export const createExpense = async (
  accessToken: string,
  payload: CreateExpensePayload,
): Promise<Expense> => {
  const response = await makeRequest(`${AUTH_API_BASE_URL}/expenses`, {
    method: 'POST',
    headers: getAuthHeaders(accessToken),
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to create expense.'));
  }

  const body = await parseUnknownBody(response);
  const mapped = mapMutationResultExpense(body);
  if (!mapped) {
    throw new Error('Unexpected create expense response.');
  }

  return mapped;
};

/** PATCH /expenses/{id} — update an expense. */
export const updateExpense = async (
  accessToken: string,
  expenseId: string,
  payload: UpdateExpensePayload,
): Promise<Expense> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/expenses/${encodeURIComponent(expenseId)}`,
    {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to update expense.'));
  }

  const body = await parseUnknownBody(response);
  const mapped = mapMutationResultExpense(body);
  if (!mapped) {
    throw new Error('Unexpected update expense response.');
  }

  return mapped;
};

/** DELETE /expenses/{id} — remove expense row. */
export const deleteExpense = async (
  accessToken: string,
  expenseId: string,
): Promise<DeleteExpenseResult> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/expenses/${encodeURIComponent(expenseId)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(accessToken),
    },
  );

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to delete expense.'));
  }

  const body = await parseUnknownBody(response);
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const obj = body as Record<string, unknown>;
    return {
      success: true,
      message: getString(
        obj,
        ['message', 'detail'],
        'Expense deleted successfully.',
      ),
    };
  }

  return {
    success: true,
    message: 'Expense deleted successfully.',
  };
};

const mapExpenseCategory = (raw: unknown): ExpenseCategory | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const obj = raw as Record<string, unknown>;
  const id = getString(obj, ['id', '_id', 'categoryId', 'category_id']);
  const name = getString(obj, ['name']);
  if (!id || !name) return null;

  const countObj =
    obj._count && typeof obj._count === 'object' && !Array.isArray(obj._count)
      ? (obj._count as Record<string, unknown>)
      : null;
  const expenseCount = Number(countObj?.expenses ?? 0);

  return {
    id,
    name,
    status: obj.status !== false,
    createdAt: getString(obj, ['createdAt', 'created_at']) || undefined,
    updatedAt: getString(obj, ['updatedAt', 'updated_at']) || undefined,
    _count: { expenses: Number.isFinite(expenseCount) ? expenseCount : 0 },
  };
};

/** GET /expenses/categories — list managed categories for this restaurant. */
export const listExpenseCategories = async (
  accessToken: string,
): Promise<ExpenseCategory[]> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/expenses/categories`,
    {
      method: 'GET',
      headers: getAuthHeaders(accessToken),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to load expense categories.'),
    );
  }

  const body = (await response.json()) as unknown;
  const list = getListData(body);
  return list
    .map(mapExpenseCategory)
    .filter((row): row is ExpenseCategory => row !== null);
};

/** POST /expenses/categories — create a category. */
export const createExpenseCategory = async (
  accessToken: string,
  payload: CreateExpenseCategoryPayload,
): Promise<ExpenseCategory> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/expenses/categories`,
    {
      method: 'POST',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to create expense category.'),
    );
  }

  const mapped = mapExpenseCategory(await parseUnknownBody(response));
  if (!mapped) {
    throw new Error('Unexpected create expense category response.');
  }
  return mapped;
};

/** PATCH /expenses/categories/{id} — rename or toggle status. */
export const updateExpenseCategory = async (
  accessToken: string,
  categoryId: string,
  payload: UpdateExpenseCategoryPayload,
): Promise<ExpenseCategory> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/expenses/categories/${encodeURIComponent(categoryId)}`,
    {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to update expense category.'),
    );
  }

  const mapped = mapExpenseCategory(await parseUnknownBody(response));
  if (!mapped) {
    throw new Error('Unexpected update expense category response.');
  }
  return mapped;
};

/** DELETE /expenses/categories/{id} — remove an unused category. */
export const deleteExpenseCategory = async (
  accessToken: string,
  categoryId: string,
): Promise<void> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/expenses/categories/${encodeURIComponent(categoryId)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(accessToken),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to delete expense category.'),
    );
  }
};
