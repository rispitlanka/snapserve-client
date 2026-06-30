import {
  DEFAULT_BILL_PRINT_SETTINGS,
  type BillPrintSettings,
} from '@/lib/print';

const SETTINGS_KEY = 'snapserve:billPrintSettings';

export const loadLocalBillPrintSettings = (): BillPrintSettings | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BillPrintSettings>;
    return { ...DEFAULT_BILL_PRINT_SETTINGS, ...parsed };
  } catch {
    return null;
  }
};

export const saveLocalBillPrintSettings = (
  settings: BillPrintSettings,
): void => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* ignore quota errors */
  }
};

export const billSettingsEqual = (
  a: BillPrintSettings,
  b: BillPrintSettings,
): boolean => JSON.stringify(a) === JSON.stringify(b);
