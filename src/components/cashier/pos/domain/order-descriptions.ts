/**
 * Cashier-entered order descriptions, kept only in this browser. The backend
 * has no field for them, so they are keyed by server order id.
 */
const STORAGE_PREFIX = 'snapserve:orderDescription:v1:';

const storageKey = (orderId: string) => `${STORAGE_PREFIX}${orderId.trim()}`;

export const ORDER_DESCRIPTION_MAX_LENGTH = 60;

export const loadOrderDescription = (orderId: string): string => {
  if (typeof window === 'undefined' || !orderId.trim()) return '';
  try {
    return localStorage.getItem(storageKey(orderId))?.trim() ?? '';
  } catch {
    return '';
  }
};

/** Saves the description, or removes it when blank. */
export const saveOrderDescription = (
  orderId: string,
  description: string,
): void => {
  if (typeof window === 'undefined' || !orderId.trim()) return;
  const value = description.trim().slice(0, ORDER_DESCRIPTION_MAX_LENGTH);
  try {
    if (value) {
      localStorage.setItem(storageKey(orderId), value);
    } else {
      localStorage.removeItem(storageKey(orderId));
    }
  } catch {
    /* quota */
  }
};
