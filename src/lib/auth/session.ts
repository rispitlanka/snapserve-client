import { AUTH_STORAGE_KEY } from './constants';
import type { AuthSession } from './types';

export const getAuthSession = (): AuthSession | null => {
  if (typeof window === 'undefined') return null;

  const raw = localStorage.getItem(AUTH_STORAGE_KEY);
  if (!raw) return null;

  try {
    return JSON.parse(raw) as AuthSession;
  } catch {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    return null;
  }
};

export const saveAuthSession = (session: AuthSession) => {
  if (typeof window === 'undefined') return;
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
};

export const clearAuthSession = () => {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(AUTH_STORAGE_KEY);
};

/** Other browsers after close-shift / last-session logout. */
export const redirectIfAuthSessionEnded = (
  status: number,
  message: string,
) => {
  if (typeof window === 'undefined') return;
  if (status !== 401) return;
  const text = message.toLowerCase();
  if (
    !text.includes('register session is not active') &&
    !text.includes('invalid refresh token')
  ) {
    return;
  }
  if (window.location.pathname === '/signin') return;
  clearAuthSession();
  window.location.replace('/signin');
};
