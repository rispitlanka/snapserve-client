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
  return listPurchasesEligibleForCreditSettlement(purchases)
    .map((purchase) => {
      const row = purchase as Record<string, unknown>;
      const amount = getPurchaseOutstandingAmount(row) ?? 0;
      const date =
        getDate(
          row.receiveDate ??
            row.receive_date ??
            row.createdAt ??
            row.created_at,
        ) ?? new Date(0);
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
        `${supplierName}-${date.getTime()}`,
      );

      return { id, supplierName, amount, date, referenceNo };
    })
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .map((entry) => ({
      id: entry.id,
      supplierName: entry.supplierName,
      amount: entry.amount,
      dateLabel: formatDateTimeForDisplay(entry.date),
      referenceNo: entry.referenceNo,
    }));
}
