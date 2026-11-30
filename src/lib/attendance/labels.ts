import type { AttendanceStatus } from './types';

/** Order the status buttons and legend appear in. */
export const ATTENDANCE_STATUSES: AttendanceStatus[] = [
  'PRESENT',
  'ABSENT',
  'HALF_DAY',
  'PAID_LEAVE',
  'UNPAID_LEAVE',
  'DAY_OFF',
  'HOLIDAY',
];

/** Short codes for grid cells and compact buttons. */
export const ATTENDANCE_SHORT: Record<AttendanceStatus, string> = {
  PRESENT: 'P',
  ABSENT: 'A',
  HALF_DAY: '½',
  PAID_LEAVE: 'PL',
  UNPAID_LEAVE: 'UL',
  DAY_OFF: 'Off',
  HOLIDAY: 'Hol',
};

/** Statuses on which times and OT can be recorded (matches the backend). */
export const WORKED_STATUSES: ReadonlySet<AttendanceStatus> = new Set([
  'PRESENT',
  'HALF_DAY',
  'DAY_OFF',
  'HOLIDAY',
]);

/**
 * Cell/button colours. Each status has a distinct hue and its short code is
 * always shown, so colour is never the only signal.
 */
export const ATTENDANCE_COLOR: Record<AttendanceStatus, string> = {
  PRESENT:
    'bg-success-50 text-success-700 border-success-200 dark:bg-success-500/15 dark:text-success-400 dark:border-success-500/30',
  ABSENT:
    'bg-error-50 text-error-700 border-error-200 dark:bg-error-500/15 dark:text-error-400 dark:border-error-500/30',
  HALF_DAY:
    'bg-warning-50 text-warning-700 border-warning-200 dark:bg-warning-500/15 dark:text-warning-400 dark:border-warning-500/30',
  PAID_LEAVE:
    'bg-blue-light-50 text-blue-light-700 border-blue-light-200 dark:bg-blue-light-500/15 dark:text-blue-light-400 dark:border-blue-light-500/30',
  UNPAID_LEAVE:
    'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/15 dark:text-orange-400 dark:border-orange-500/30',
  DAY_OFF:
    'bg-gray-100 text-gray-700 border-gray-200 dark:bg-white/10 dark:text-gray-300 dark:border-white/15',
  HOLIDAY:
    'bg-brand-50 text-brand-700 border-brand-200 dark:bg-brand-500/15 dark:text-brand-400 dark:border-brand-500/30',
};

/** "2026-12" → "December 2026" */
export const formatMonthLabel = (month: string): string => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
  });
};

/** "2026-12-01" → "Tue, 1 Dec 2026" */
export const formatDayLabel = (date: string): string => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

/** Local calendar date as "YYYY-MM-DD". */
export const todayLocal = (): string => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Add days to a "YYYY-MM-DD" date. */
export const shiftDate = (date: string, days: number): string => {
  const [y, m, d] = date.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  return next.toISOString().slice(0, 10);
};

/** Add months to a "YYYY-MM" month. */
export const shiftMonth = (month: string, months: number): string => {
  const [y, m] = month.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1 + months, 1));
  return next.toISOString().slice(0, 7);
};
