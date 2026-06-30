'use client';

import {
  AdminTableFrame,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from '@/components/admin/AdminTable';
import AppLoader from '@/components/common/AppLoader';
import { ROLE_DASHBOARD_ROUTE, getAuthSession } from '@/lib/auth';
import {
  formatDateTimeForDisplay,
  formatPaymentMethodCode,
  humanizeCodeLabel,
} from '@/lib/format';
import {
  canSettlePurchaseCredit,
  getPurchaseOutstandingAmount,
  listPurchases,
} from '@/lib/purchases';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

type PurchaseItemsViewClientProps = {
  purchaseId: string;
};

type PurchaseLine = {
  id: string;
  name: string;
  purchasePrice: number;
  qty: number;
  total: number;
};

type PurchasePayment = {
  id: string;
  method: string;
  amount: number;
  note: string;
  createdAt: string;
};

const formatMoney = (value: number): string =>
  value.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const parsePurchasePayments = (
  row: Record<string, unknown>,
): PurchasePayment[] => {
  const rawPayments = row.payments ?? row.paymentHistory ?? row.payment_history;
  if (!Array.isArray(rawPayments)) return [];

  return rawPayments
    .map((entry, index) => {
      const payment = entry as Record<string, unknown>;
      const amount = toNumber(
        payment.amount ?? payment.paidAmount ?? payment.paid_amount,
      );
      if (amount <= 0) return null;

      return {
        id: getField(payment, ['id'], `payment-${index + 1}`),
        method: getField(
          payment,
          ['method', 'paymentMethod', 'payment_method'],
          '—',
        ),
        amount,
        note: getField(payment, ['note', 'notes', 'description'], '—'),
        createdAt: getField(
          payment,
          ['createdAt', 'created_at', 'paymentDate', 'payment_date'],
          '',
        ),
      };
    })
    .filter((payment): payment is PurchasePayment => payment !== null)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
};

const getList = (raw: unknown): Array<Record<string, unknown>> => {
  if (Array.isArray(raw)) return raw as Array<Record<string, unknown>>;
  if (!raw || typeof raw !== 'object') return [];
  const body = raw as Record<string, unknown>;
  const candidates = [
    body.data,
    body.items,
    body.results,
    body.lines,
    body.lineItems,
  ];
  for (const candidate of candidates) {
    if (Array.isArray(candidate))
      return candidate as Array<Record<string, unknown>>;
  }
  return [];
};

const getField = (
  record: Record<string, unknown>,
  keys: string[],
  fallback = '—',
): string => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value))
      return String(value);
  }
  return fallback;
};

const toNumber = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
};

export default function PurchaseItemsViewClient({
  purchaseId,
}: PurchaseItemsViewClientProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('—');
  const [showSettlementAction, setShowSettlementAction] = useState(false);
  const [lines, setLines] = useState<PurchaseLine[]>([]);
  const [payments, setPayments] = useState<PurchasePayment[]>([]);
  const [subTotal, setSubTotal] = useState(0);
  const [paidTotal, setPaidTotal] = useState(0);
  const [outstandingTotal, setOutstandingTotal] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('—');
  const [paymentStatus, setPaymentStatus] = useState('—');
  const [resolvedPurchaseId, setResolvedPurchaseId] = useState('');

  useEffect(() => {
    const loadPurchase = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace('/signin');
        return;
      }
      if (session.user.role !== 'admin') {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }

      setIsLoading(true);
      setError('');
      try {
        const purchases = await listPurchases(session.accessToken);
        const decodedId = decodeURIComponent(purchaseId);
        const target = purchases.find((purchase) => {
          const p = purchase as Record<string, unknown>;
          return (
            p.id === decodedId ||
            getField(p, ['refNo', 'ref_no', 'reference']) === decodedId
          );
        });
        if (!target) {
          setError('Purchase record not found.');
          setLines([]);
          setPayments([]);
          return;
        }

        const row = target as Record<string, unknown>;
        setResolvedPurchaseId(String(row.id));
        setReference(getField(row, ['refNo', 'ref_no', 'reference']));
        setPaymentMethod(getField(row, ['paymentMethod', 'payment_method']));
        setPaymentStatus(getField(row, ['paymentStatus', 'payment_status']));
        setSubTotal(toNumber(row.subTotal ?? row.sub_total ?? row.total));
        setPaidTotal(toNumber(row.paidTotal ?? row.paid_total));
        const outstanding = getPurchaseOutstandingAmount(row) ?? 0;
        setOutstandingTotal(outstanding);
        setShowSettlementAction(
          canSettlePurchaseCredit(
            getField(row, ['paymentMethod', 'payment_method'], ''),
            getField(row, ['paymentStatus', 'payment_status'], ''),
            outstanding > 0 ? outstanding : null,
          ),
        );
        setPayments(parsePurchasePayments(row));
        const lineRows = getList(
          row.items ?? row.lines ?? row.lineItems ?? row.orderItems,
        );
        const mapped = lineRows.map((line, index) => {
          const lineId = getField(
            line,
            ['inventoryItemId', 'inventory_item_id', 'itemId', 'item_id', 'id'],
            `line-${index + 1}`,
          );
          const itemName = getField(
            line,
            ['itemName', 'item_name', 'name', 'productName'],
            '—',
          );
          const purchasePrice = toNumber(
            line.purchasePrice ??
              line.purchase_price ??
              line.unitPrice ??
              line.unit_price ??
              line.costPrice,
          );
          const qty = toNumber(
            line.quantity ?? line.qty ?? line.count ?? line.units,
          );
          const total =
            toNumber(line.total ?? line.lineTotal ?? line.line_total) ||
            purchasePrice * qty;
          return {
            id: lineId,
            name: itemName,
            purchasePrice,
            qty,
            total,
          };
        });
        setLines(mapped);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to load purchase items.',
        );
      } finally {
        setIsLoading(false);
      }
    };

    void loadPurchase();
  }, [purchaseId, router]);

  const formattedTotal = useMemo(
    () => lines.reduce((sum, item) => sum + item.total, 0),
    [lines],
  );

  if (isLoading) {
    return <AppLoader message="Loading purchase items..." />;
  }

  return (
    <div className="space-y-6">
      <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
              View Purchase Items
            </h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Reference: {reference}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {showSettlementAction && resolvedPurchaseId ? (
              <button
                type="button"
                onClick={() =>
                  router.push(
                    `/manage-purchases/settlement?purchaseId=${encodeURIComponent(resolvedPurchaseId)}`,
                  )
                }
                className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                Make Settlement
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => router.push('/manage-purchases/summary')}
              className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              Back to Summary
            </button>
          </div>
        </div>

        {error ? (
          <div className="rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
            {error}
          </div>
        ) : null}

        <AdminTableFrame>
          <Table className="divide-y divide-gray-200 dark:divide-gray-700">
            <TableHeader>
              <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <TableCell isHeader className="px-3 py-3">
                  #
                </TableCell>
                <TableCell isHeader className="px-3 py-3">
                  Item Name
                </TableCell>
                <TableCell isHeader className="px-3 py-3 text-right">
                  Purchase price
                </TableCell>
                <TableCell isHeader className="px-3 py-3 text-right">
                  Quantity
                </TableCell>
                <TableCell isHeader className="px-3 py-3 text-right">
                  Total Cost
                </TableCell>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
              {lines.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                  >
                    No purchase items found for this record.
                  </TableCell>
                </TableRow>
              ) : (
                lines.map((line, index) => (
                  <TableRow key={`${line.id}-${index}`}>
                    <TableCell className="px-3 py-3 text-sm text-gray-700 dark:text-gray-300">
                      {index + 1}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                      {line.name}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-right text-sm text-gray-700 dark:text-gray-300">
                      {line.purchasePrice.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-right text-sm text-gray-700 dark:text-gray-300">
                      {line.qty.toLocaleString()}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-right text-sm font-medium text-gray-800 dark:text-gray-100">
                      {line.total.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </AdminTableFrame>

        {lines.length > 0 ? (
          <div className="flex justify-end">
            <p className="text-sm font-semibold text-gray-800 dark:text-white/90">
              Total Cost:{' '}
              {formattedTotal.toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </p>
          </div>
        ) : null}
      </section>

      <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
        <div>
          <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Payment History
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Credit settlements recorded against this purchase.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-gray-200 p-3 dark:border-gray-700">
            <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Payment Method
            </p>
            <p className="mt-2 text-sm font-semibold text-gray-800 dark:text-gray-100">
              {formatPaymentMethodCode(paymentMethod)}
            </p>
          </div>
          <div className="rounded-xl border border-gray-200 p-3 dark:border-gray-700">
            <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Subtotal
            </p>
            <p className="mt-2 text-sm font-semibold text-gray-800 dark:text-gray-100">
              {formatMoney(subTotal)}
            </p>
          </div>
          <div className="rounded-xl border border-gray-200 p-3 dark:border-gray-700">
            <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Paid Total
            </p>
            <p className="mt-2 text-sm font-semibold text-brand-700 dark:text-brand-400">
              {formatMoney(paidTotal)}
            </p>
          </div>
          <div className="rounded-xl border border-gray-200 p-3 dark:border-gray-700">
            <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Outstanding
            </p>
            <p className="mt-2 text-sm font-semibold text-error-600 dark:text-error-400">
              {formatMoney(outstandingTotal)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
          <span>Status:</span>
          <span className="font-medium text-gray-800 dark:text-gray-100">
            {humanizeCodeLabel(paymentStatus)}
          </span>
        </div>

        <AdminTableFrame>
          <Table className="divide-y divide-gray-200 dark:divide-gray-700">
            <TableHeader>
              <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <TableCell isHeader className="px-3 py-3">
                  Date
                </TableCell>
                <TableCell isHeader className="px-3 py-3">
                  Method
                </TableCell>
                <TableCell isHeader className="px-3 py-3 text-right">
                  Amount
                </TableCell>
                <TableCell isHeader className="px-3 py-3">
                  Note
                </TableCell>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
              {payments.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={4}
                    className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                  >
                    No payment history recorded for this purchase yet.
                  </TableCell>
                </TableRow>
              ) : (
                payments.map((payment) => (
                  <TableRow key={payment.id}>
                    <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                      {payment.createdAt
                        ? formatDateTimeForDisplay(payment.createdAt)
                        : '—'}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-sm text-gray-700 dark:text-gray-200">
                      {formatPaymentMethodCode(payment.method)}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-right text-sm font-medium text-gray-800 dark:text-gray-100">
                      {formatMoney(payment.amount)}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                      {payment.note}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </AdminTableFrame>
      </section>
    </div>
  );
}
