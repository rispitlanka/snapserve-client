import { formatDateTimeForDisplay } from '@/lib/format';
import {
  getPurchaseOutstandingAmount,
  listPurchasesEligibleForCreditSettlement,
} from './payment-status';

export type PurchaseCreditSummaryRecord = {
  id: string;
  supplierName: string;
  amount: number;
  dateLabel: string;
  referenceNo: string;
};

const getField = (
  record: Record<string, unknown>,
  keys: string[],
  fallback = '',
): string => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value))
      return String(value);
  }
  return fallback;
};

const getDate = (value: unknown): Date | null => {
  if (value == null) return null;
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

/** Unsettled credit purchases — same eligibility as Manage Purchases → Credit settlement dropdown. */
export function buildPurchaseCreditSummaries(
  purchases: readonly unknown[],
  supplierNameById: Record<string, string> = {},
): PurchaseCreditSummaryRecord[] {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfUpcomingWeek = new Date(startOfToday.getTime() + 7 * 24 * 60 * 60 * 1000);

  return listPurchasesEligibleForCreditSettlement(purchases)
    .map((purchase) => {
      const row = purchase as Record<string, unknown>;
      const amount = getPurchaseOutstandingAmount(row) ?? 0;
      const dueDate =
        getDate(
          row.creditDueDate ??
            row.credit_due_date
        );
      const supplierNameFromRow = getField(row, [
        'supplierName',
        'supplier_name',
        'vendorName',
        'vendor_name',
      ]);
      const supplierId = getField(row, ['supplierId', 'supplier_id']);
      const supplierName =
        supplierNameFromRow ||
        (supplierId ? supplierNameById[supplierId] : '') ||
        'Unknown Supplier';
      const referenceNo = getField(row, ['refNo', 'ref_no', 'reference'], '—');
      const id = getField(
        row,
        ['id', 'purchaseId', 'purchase_id'],
        `${supplierName}-${dueDate ? dueDate.getTime() : 0}`,
      );

      return { id, supplierName, amount, dueDate, referenceNo };
    })
    .filter((entry) => {
      if (!entry.dueDate) return false;
      return entry.dueDate >= startOfToday && entry.dueDate <= endOfUpcomingWeek;
    })
    .sort((a, b) => a.dueDate!.getTime() - b.dueDate!.getTime())
    .map((entry) => {
      const y = entry.dueDate!.getFullYear();
      const m = String(entry.dueDate!.getMonth() + 1).padStart(2, '0');
      const d = String(entry.dueDate!.getDate()).padStart(2, '0');
      return {
        id: entry.id,
        supplierName: entry.supplierName,
        amount: entry.amount,
        dateLabel: `Due: ${y}-${m}-${d}`,
        referenceNo: entry.referenceNo,
      };
    });
}
