const KNOWN_ABBREVIATIONS = new Set([
  'API',
  'ID',
  'URL',
  'VAT',
  'GST',
  'IBAN',
  'SWIFT',
  'POS',
  'KOT',
  'SKU',
  'QR',
  'UPI',
  'NEFT',
  'IMPS',
  'RTGS',
]);

const normalizeCodeKey = (raw: string): string =>
  raw
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');

const splitIdentifier = (raw: string): string[] =>
  raw
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

const capitalizeWord = (word: string): string => {
  const upper = word.toUpperCase();
  if (KNOWN_ABBREVIATIONS.has(upper)) return upper;
  if (!word) return '';
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: 'Cash',
  CARD: 'Card',
  BANK: 'Bank',
  BANK_TRANSFER: 'Bank Transfer',
  CREDIT: 'Credit',
  DEBIT: 'Debit',
  MOBILE: 'Mobile Wallet',
  WALLET: 'Wallet',
};

export const SALE_TYPE_LABELS: Record<string, string> = {
  DINEIN: 'Dine-In',
  DINE_IN: 'Dine-In',
  TAKEAWAY: 'Take-Away',
  TAKE_AWAY: 'Take-Away',
  DELIVERY: 'Delivery',
};

export const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  CLEANING: 'Cleaning',
  DEFAULT: 'General',
  INSTALLMENTS: 'Installments',
  KITCHEN: 'Kitchen',
  MARKETING: 'Marketing',
  STAFF_SALARY: 'Staff Salary',
  STAFF_UTILITY: 'Staff Utility',
  UTILITY: 'Utility',
  OTHER: 'General',
  RENT: 'Installments',
  UTILITIES: 'Utility',
  SALARY: 'Staff Salary',
  TRANSPORT: 'General',
  MAINTENANCE: 'General',
};

export const PETTY_CASH_TYPE_LABELS: Record<string, string> = {
  EXPENSE: 'Expense',
  REIMBURSEMENT: 'Reimbursement',
};

export const ASSET_TRANSACTION_TYPE_LABELS: Record<string, string> = {
  ADD: 'Add',
  DEDUCT: 'Deduct',
};

export const ASSET_TRANSACTION_REASON_LABELS: Record<string, string> = {
  PURCHASED: 'Purchased',
  BROKEN: 'Broken',
  LOST: 'Lost',
  RETURNED: 'Returned',
};

export const USER_ROLE_LABELS: Record<string, string> = {
  SUPERADMIN: 'Super Admin',
  ADMIN: 'Restaurant Admin',
  CASHIER: 'Cashier',
  MANAGER: 'Manager',
  WAITER: 'Waiter',
  STAFF: 'Staff',
};

export const VARIANT_CATEGORY_LABELS: Record<string, string> = {
  SIZE: 'Size',
};

const CODE_LABEL_MAP: Record<string, string> = {
  ...PAYMENT_METHOD_LABELS,
  ...SALE_TYPE_LABELS,
  ...EXPENSE_CATEGORY_LABELS,
  ...PETTY_CASH_TYPE_LABELS,
  ...ASSET_TRANSACTION_TYPE_LABELS,
  ...ASSET_TRANSACTION_REASON_LABELS,
  ...USER_ROLE_LABELS,
  ...VARIANT_CATEGORY_LABELS,
  PARTIAL: 'Partial',
  PARTIAL_SETTLED: 'Partial Settled',
  PARTIALLY_SETTLED: 'Partially Settled',
  PENDING: 'Pending',
  PENDING_APPROVAL: 'Pending Approval',
  SETTLED: 'Settled',
  COMPLETED: 'Completed',
  PAID: 'Paid',
  FULLY_PAID: 'Fully Paid',
  FULL_PAID: 'Full Paid',
  OPEN: 'Open',
  DRAFT: 'Draft',
  VOID: 'Void',
  CANCELLED: 'Cancelled',
  CANCELED: 'Canceled',
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
  AVAILABLE: 'Available',
  OCCUPIED: 'Occupied',
};

const lookupCodeLabel = (
  raw: string,
  extra?: Record<string, string>,
): string | null => {
  const key = normalizeCodeKey(raw);
  if (!key) return null;
  const map = extra ? { ...CODE_LABEL_MAP, ...extra } : CODE_LABEL_MAP;
  return map[key] ?? null;
};

/** Turns API codes like bank_transfer, PARTIAL_SETTLED, or creditCardPayment into readable labels. */
export function humanizeCodeLabel(
  raw: string,
  extra?: Record<string, string>,
): string {
  if (raw === '—' || raw === '-') return raw;
  const trimmed = raw.trim();
  if (!trimmed) return '—';

  const mapped = lookupCodeLabel(trimmed, extra);
  if (mapped) return mapped;

  return splitIdentifier(trimmed).map(capitalizeWord).join(' ');
}

export const formatDisplayLabel = humanizeCodeLabel;

export function formatPaymentMethodCode(raw: string): string {
  return humanizeCodeLabel(raw, PAYMENT_METHOD_LABELS);
}

export function formatSaleTypeLabel(raw: string): string {
  if (!raw || raw === '—') return raw || '—';
  return humanizeCodeLabel(raw, SALE_TYPE_LABELS);
}

export function formatExpenseCategoryLabel(raw: string): string {
  if (!raw || raw === '—') return raw || '—';
  return humanizeCodeLabel(raw, EXPENSE_CATEGORY_LABELS);
}

export function formatPettyCashTypeLabel(raw: string): string {
  if (!raw || raw === '—') return raw || '—';
  return humanizeCodeLabel(raw, PETTY_CASH_TYPE_LABELS);
}

export function formatAssetTransactionTypeLabel(raw: string): string {
  if (!raw || raw === '—') return raw || '—';
  return humanizeCodeLabel(raw, ASSET_TRANSACTION_TYPE_LABELS);
}

export function formatAssetTransactionReasonLabel(raw: string): string {
  if (!raw || raw === '—') return raw || '—';
  return humanizeCodeLabel(raw, ASSET_TRANSACTION_REASON_LABELS);
}

export function formatUserRoleLabel(raw: string): string {
  if (!raw || raw === '—') return raw || '—';
  return humanizeCodeLabel(raw, USER_ROLE_LABELS);
}

export function formatStaffRoleLabel(raw: string): string {
  return formatUserRoleLabel(raw);
}

export function formatVariantCategoryLabel(raw: string): string {
  if (!raw || raw === '—') return raw || '—';
  return humanizeCodeLabel(raw, VARIANT_CATEGORY_LABELS);
}
