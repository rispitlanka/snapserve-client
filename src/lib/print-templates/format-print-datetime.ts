const PRINT_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
};

const PRINT_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  hour: '2-digit',
  minute: '2-digit',
};

const PRINT_DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
};

const toDate = (value: string | Date): Date | null => {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** Date only for KOT headers. */
export const formatPrintDate = (value: string | Date): string => {
  const date = toDate(value);
  if (!date) return typeof value === 'string' ? value : '';
  return date.toLocaleDateString(undefined, PRINT_DATE_OPTIONS);
};

/** Time only for KOT headers (hours and minutes, no seconds). */
export const formatPrintTime = (value: string | Date): string => {
  const date = toDate(value);
  if (!date) return typeof value === 'string' ? value : '';
  return date.toLocaleTimeString(undefined, PRINT_TIME_OPTIONS);
};

/** Date and time for bill/KOT headers (hours and minutes, no seconds). */
export const formatPrintDateTime = (value: string | Date): string => {
  const date = toDate(value);
  if (!date) return typeof value === 'string' ? value : '';
  return date.toLocaleString(undefined, PRINT_DATE_TIME_OPTIONS);
};
