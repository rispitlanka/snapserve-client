import type { PurchaseDraft } from './types';

/** Purchase invoice drafts older than this are discarded (not restored). */
export const PURCHASE_DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export const PURCHASE_DRAFT_MAX_AGE_HOURS = 24;

const parseTimestampMs = (value: unknown): number | null => {
  if (value == null) return null;
  const ms = Date.parse(String(value));
  return Number.isFinite(ms) ? ms : null;
};

/** Last activity time for TTL (prefers updated, then created). */
export const getPurchaseDraftActivityMs = (draft: PurchaseDraft): number => {
  const record = draft as Record<string, unknown>;
  const candidates = [
    draft.updatedAt,
    record.updated_at,
    record.lastSavedAt,
    record.last_saved_at,
    draft.createdAt,
    record.created_at,
  ];

  for (const raw of candidates) {
    const ms = parseTimestampMs(raw);
    if (ms !== null) return ms;
  }

  return 0;
};

export const isPurchaseDraftExpired = (
  draft: PurchaseDraft,
  nowMs = Date.now(),
): boolean => {
  const activityMs = getPurchaseDraftActivityMs(draft);
  if (activityMs <= 0) return false;
  return nowMs - activityMs > PURCHASE_DRAFT_MAX_AGE_MS;
};

export const getPurchaseDraftRemainingMs = (
  draft: PurchaseDraft,
  nowMs = Date.now(),
): number => {
  const activityMs = getPurchaseDraftActivityMs(draft);
  if (activityMs <= 0) return PURCHASE_DRAFT_MAX_AGE_MS;
  return Math.max(0, PURCHASE_DRAFT_MAX_AGE_MS - (nowMs - activityMs));
};

export const formatPurchaseDraftRemainingLabel = (
  remainingMs: number,
): string => {
  if (remainingMs <= 0) return 'expires soon';
  const totalMinutes = Math.ceil(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return `${minutes}m left`;
  if (minutes === 0) return `${hours}h left`;
  return `${hours}h ${minutes}m left`;
};
