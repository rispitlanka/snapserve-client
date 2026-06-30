import type { PublicOrder } from './types';
import {
  buildPublicOrderPosImport,
  type PublicOrderPosImport,
} from './map-to-pos';

const STORAGE_KEY = 'pos:public-order-import';

export const queuePublicOrderForPos = (order: PublicOrder): void => {
  if (typeof window === 'undefined') return;
  const payload = buildPublicOrderPosImport(order);
  window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
};

export const consumePublicOrderPosImport = (): PublicOrderPosImport | null => {
  if (typeof window === 'undefined') return null;
  const raw = window.sessionStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  window.sessionStorage.removeItem(STORAGE_KEY);
  try {
    const parsed = JSON.parse(raw) as PublicOrderPosImport;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.orderItems)
    )
      return null;
    return parsed;
  } catch {
    return null;
  }
};
