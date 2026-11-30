import { AUTH_API_BASE_URL } from '../auth/constants';

/**
 * Fetch helper for the Staff & Payroll screens (employees, attendance,
 * advances, payroll). Sends the bearer token, turns API errors into readable
 * messages, and explains a 403 in staff terms.
 */

type Json = Record<string, unknown>;

const errorMessage = async (response: Response, fallback: string) => {
  try {
    const body = (await response.json()) as Json;
    const message = body.message;
    if (Array.isArray(message)) {
      const parts = message.filter((m): m is string => typeof m === 'string');
      if (parts.length) return parts.join(', ');
    }
    if (typeof message === 'string' && message.trim()) return message;
  } catch {
    // fall through
  }
  if (response.status === 403) {
    return 'Only the restaurant admin can manage staff.';
  }
  return fallback;
};

export const request = async <T>(
  accessToken: string,
  path: string,
  init: RequestInit,
  fallbackError: string,
): Promise<T> => {
  let response: Response;
  try {
    response = await fetch(`${AUTH_API_BASE_URL}${path}`, {
      ...init,
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
    });
  } catch {
    throw new Error('Unable to reach the server. Check your connection.');
  }
  if (!response.ok) {
    throw new Error(await errorMessage(response, fallbackError));
  }
  return (await response.json()) as T;
};
