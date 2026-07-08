const CURRENCY_FRACTION_OPTIONS: Intl.NumberFormatOptions = {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
};

const LKR_CURRENCY_FORMATTER = new Intl.NumberFormat('en-LK', {
  style: 'currency',
  currency: 'LKR',
  ...CURRENCY_FRACTION_OPTIONS,
});

/** Coerce API / form values into a finite number for currency math and display. */
export function parseCurrencyNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.replace(/,/g, ''));
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

/** Numeric string with exactly two decimals and no grouping, e.g. `100.00`. */
export function formatCurrencyAmount(value: unknown): string {
  return parseCurrencyNumber(value).toFixed(2);
}

/** Locale-formatted amount with grouping and exactly two decimals, e.g. `1,000.00`. */
export function formatMoney(value: unknown): string {
  return parseCurrencyNumber(value).toLocaleString(
    undefined,
    CURRENCY_FRACTION_OPTIONS,
  );
}

/** Like `formatMoney`, but returns an em dash when the value is not numeric. */
export function formatMoneyOrDash(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return formatMoney(value);
  }
  if (
    typeof value === 'string' &&
    value.trim() &&
    !Number.isNaN(Number(value))
  ) {
    return formatMoney(Number(value));
  }
  return '—';
}

/** `LKR 1,000.00` */
export function formatLkr(value: unknown): string {
  return `LKR ${formatMoney(value)}`;
}

/** `Rs. 1,000.00` */
export function formatRs(value: unknown): string {
  return `Rs. ${formatMoney(value)}`;
}

/** Intl currency format for LKR, e.g. `LKR 1,000.00`. */
export function formatCurrencyIntl(value: unknown): string {
  return LKR_CURRENCY_FORMATTER.format(parseCurrencyNumber(value));
}

/** `LKR —` when value is null/undefined/NaN; otherwise `LKR 1,000.00`. */
export function formatLkrOrDash(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'number' && Number.isNaN(value)) return '—';
  const parsed = parseCurrencyNumber(value);
  if (
    typeof value === 'string' &&
    value.trim() &&
    Number.isNaN(Number(value.replace(/,/g, '')))
  ) {
    return '—';
  }
  if (typeof value !== 'number' && typeof value !== 'string') return '—';
  return formatLkr(parsed);
}

/** Parse a user-entered price string for display; returns em dash when empty/invalid. */
export function formatPriceDisplay(raw: string | undefined): string {
  if (!raw?.trim()) return '—';
  const n = Number.parseFloat(raw.replace(/,/g, ''));
  if (!Number.isFinite(n)) return raw.trim();
  return formatMoney(n);
}
