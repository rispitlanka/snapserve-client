const NON_CREDIT_PAYMENT_METHODS = new Set(['CASH', 'CARD', 'BANK_TRANSFER']);

const PURCHASE_OUTSTANDING_KEYS = [
  'outstanding',
  'outstandingAmount',
  'outstanding_amount',
  'remainingBalance',
  'remaining_balance',
  'balance',
  'dueAmount',
  'due_amount',
  'creditOutstanding',
  'credit_outstanding',
] as const;

export function normalizePurchaseStatusCode(value: unknown): string {
  if (value == null) return '';
  const normalized = String(value).trim().toUpperCase();
  if (normalized === '—' || normalized === '-') return '';
  return normalized;
}

export function isSettledPurchaseStatus(status: unknown): boolean {
  const normalized = normalizePurchaseStatusCode(status);
  return (
    normalized === 'SETTLED' ||
    normalized === 'COMPLETED' ||
    normalized === 'PAID' ||
    normalized === 'FULLY_PAID' ||
    normalized === 'FULL_PAID'
  );
}

export function isNonCreditPurchaseMethod(method: unknown): boolean {
  const paymentMethod = normalizePurchaseStatusCode(method);
  return paymentMethod !== '' && NON_CREDIT_PAYMENT_METHODS.has(paymentMethod);
}

/** Credit purchases only — excludes cash/card/bank payment methods. */
export function isCreditPurchasePayment(
  method: unknown,
  status: unknown,
): boolean {
  if (isNonCreditPurchaseMethod(method)) return false;

  const paymentMethod = normalizePurchaseStatusCode(method);
  const paymentStatus = normalizePurchaseStatusCode(status);

  return (
    paymentMethod === 'CREDIT' ||
    paymentStatus.includes('CREDIT') ||
    paymentStatus === 'PARTIAL' ||
    paymentStatus === 'PARTIALLY_SETTLED' ||
    paymentStatus === 'PARTIAL_SETTLED'
  );
}

const pickPurchaseString = (
  record: Record<string, unknown>,
  keys: string[],
): string => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
};

export function getPurchaseOutstandingAmount(
  record: Record<string, unknown>,
): number | null {
  const method = pickPurchaseString(record, [
    'paymentMethod',
    'payment_method',
  ]);
  if (isNonCreditPurchaseMethod(method)) return 0;

  for (const key of PURCHASE_OUTSTANDING_KEYS) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

/** True when a credit purchase still has balance due and can accept settlement. */
export function canSettlePurchaseCredit(
  method: unknown,
  status: unknown,
  outstanding: number | null,
): boolean {
  if (outstanding == null || outstanding <= 0) return false;
  if (isSettledPurchaseStatus(status)) return false;
  if (isNonCreditPurchaseMethod(method)) return false;
  return isCreditPurchasePayment(method, status);
}

/** Same eligibility check used by Manage Purchases → Credit settlement dropdown. */
export function isPurchaseEligibleForCreditSettlement(
  purchase: Record<string, unknown>,
): boolean {
  return canSettlePurchaseCredit(
    pickPurchaseString(purchase, ['paymentMethod', 'payment_method']),
    pickPurchaseString(purchase, ['paymentStatus', 'payment_status']),
    getPurchaseOutstandingAmount(purchase),
  );
}

/** Purchases that appear in the credit settlement purchase selector. */
export function listPurchasesEligibleForCreditSettlement<T>(
  purchases: readonly T[],
): T[] {
  return purchases.filter((purchase) =>
    isPurchaseEligibleForCreditSettlement(purchase as Record<string, unknown>),
  );
}
