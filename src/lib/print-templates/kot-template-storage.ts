const STORAGE_PREFIX = 'snapserve:kotPrintTemplate:v1:';

const storageKey = (restaurantId: string) =>
  `${STORAGE_PREFIX}${restaurantId.trim() || 'unknown'}`;

/** Persist KOT HTML from register bootstrap or API for cashier offline reuse. */
export const saveLocalKotPrintTemplate = (
  restaurantId: string,
  html: string,
): void => {
  if (typeof window === 'undefined' || !restaurantId.trim()) return;
  const trimmed = html.trim();
  if (!trimmed) return;
  try {
    localStorage.setItem(
      storageKey(restaurantId),
      JSON.stringify({ html: trimmed, savedAt: new Date().toISOString() }),
    );
  } catch {
    /* quota */
  }
};

export const loadLocalKotPrintTemplate = (
  restaurantId: string,
): string | null => {
  if (typeof window === 'undefined' || !restaurantId.trim()) return null;
  try {
    const raw = localStorage.getItem(storageKey(restaurantId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { html?: string };
    const html = parsed?.html?.trim() ?? '';
    return html || null;
  } catch {
    return null;
  }
};

export const clearLocalKotPrintTemplate = (restaurantId?: string): void => {
  if (typeof window === 'undefined') return;
  try {
    if (restaurantId?.trim()) {
      localStorage.removeItem(storageKey(restaurantId));
      return;
    }
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(STORAGE_PREFIX)) keysToRemove.push(key);
    }
    for (const key of keysToRemove) localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
};
