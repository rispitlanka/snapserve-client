const NON_CREDIT_PAYMENT_METHODS = new Set(["CASH", "CARD", "BANK_TRANSFER"]);

const PURCHASE_OUTSTANDING_KEYS = [
  "outstanding",
  "outstandingAmount",
  "outstanding_amount",
  "remainingBalance",
  "remaining_balance",
  "balance",
  "dueAmount",
  "due_amount",
  "creditOutstanding",
  "credit_outstanding",
] as const;

export function normalizePurchaseStatusCode(value: unknown): string {
  if (value == null) return "";
  const normalized = String(value).trim().toUpperCase();
  if (normalized === "—" || normalized === "-") return "";
  return normalized;
}

export function isSettledPurchaseStatus(status: unknown): boolean {
  const normalized = normalizePurchaseStatusCode(status);
  return (
    normalized === "SETTLED" ||
    normalized === "COMPLETED" ||
    normalized === "PAID" ||
    normalized === "FULLY_PAID" ||
    normalized === "FULL_PAID"
  );
}

export function isNonCreditPurchaseMethod(method: unknown): boolean {
  const paymentMethod = normalizePurchaseStatusCode(method);
  return paymentMethod !== "" && NON_CREDIT_PAYMENT_METHODS.has(paymentMethod);
}

/** Credit purchases only — excludes cash/card/bank payment methods. */
export function isCreditPurchasePayment(method: unknown, status: unknown): boolean {
  if (isNonCreditPurchaseMethod(method)) return false;

  const paymentMethod = normalizePurchaseStatusCode(method);
  const paymentStatus = normalizePurchaseStatusCode(status);

  return (
    paymentMethod === "CREDIT" ||
    paymentStatus.includes("CREDIT") ||
    paymentStatus === "PARTIAL" ||
    paymentStatus === "PARTIALLY_SETTLED" ||
    paymentStatus === "PARTIAL_SETTLED"
  );
}

export function getPurchaseOutstandingAmount(record: Record<string, unknown>): number | null {
  for (const key of PURCHASE_OUTSTANDING_KEYS) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim()) {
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
  outstanding: number | null
): boolean {
  if (outstanding == null || outstanding <= 0) return false;
  if (isSettledPurchaseStatus(status)) return false;
  if (isNonCreditPurchaseMethod(method)) return false;
  return isCreditPurchasePayment(method, status);
}
