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
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import type { Register } from '@/lib/auth';
import { ROLE_DASHBOARD_ROUTE, getAuthSession } from '@/lib/auth';
import {
  formatDateTimeForDisplay,
  formatMoney,
  formatPaymentMethodCode,
  humanizeCodeLabel,
} from '@/lib/format';
import {
  cancelPurchaseReturn,
  canSettlePurchaseCredit,
  createPurchaseReturn,
  getPurchaseOutstandingAmount,
  listPurchases,
} from '@/lib/purchases';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type PurchaseItemsViewClientProps = {
  purchaseId: string;
};

type PurchaseLine = {
  id: string;
  purchaseItemId: string;
  name: string;
  purchasePrice: number;
  qty: number;
  total: number;
  returnedQty: number;
  returnableQty: number;
  currentStock: number;
  unit: string;
};

type PurchasePayment = {
  id: string;
  method: string;
  amount: number;
  note: string;
  createdAt: string;
};

type PurchaseReturnRecord = {
  id: string;
  returnDate: string;
  status: string;
  totalValue: number;
  appliedToOutstanding: number;
  refundAmount: number;
  refundMethod: string;
  reason: string;
  cancelReason: string;
  createdByName: string;
  lines: Array<{ itemName: string; quantity: number; total: number }>;
};

type RefundMethod = 'CASH' | 'BANK_TRANSFER';

const selectClass =
  'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

const qtyInputClass =
  'h-9 w-24 rounded-lg border border-gray-300 bg-transparent px-2 text-right text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

/** Money and quantities use 3 decimal places, like the backend. */
const round3 = (value: number) => Math.round(value * 1000) / 1000;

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

const parsePurchaseReturns = (
  row: Record<string, unknown>,
): PurchaseReturnRecord[] => {
  if (!Array.isArray(row.returns)) return [];
  return (row.returns as Array<Record<string, unknown>>).map((ret, index) => {
    const createdBy = ret.createdBy as Record<string, unknown> | undefined;
    const lines = Array.isArray(ret.lines)
      ? (ret.lines as Array<Record<string, unknown>>).map((line) => ({
          itemName: getField(line, ['itemName'], '—'),
          quantity: toNumber(line.quantity),
          total: toNumber(line.total),
        }))
      : [];
    return {
      id: getField(ret, ['id'], `return-${index + 1}`),
      returnDate: getField(ret, ['returnDate', 'createdAt'], ''),
      status: getField(ret, ['status'], 'ACTIVE'),
      totalValue: toNumber(ret.totalValue),
      appliedToOutstanding: toNumber(ret.appliedToOutstanding),
      refundAmount: toNumber(ret.refundAmount),
      refundMethod: getField(ret, ['refundMethod'], ''),
      reason: getField(ret, ['reason'], ''),
      cancelReason: getField(ret, ['cancelReason'], ''),
      createdByName: createdBy ? getField(createdBy, ['name'], '—') : '—',
      lines,
    };
  });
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
  const [returns, setReturns] = useState<PurchaseReturnRecord[]>([]);
  const [subTotal, setSubTotal] = useState(0);
  const [paidTotal, setPaidTotal] = useState(0);
  const [outstandingTotal, setOutstandingTotal] = useState(0);
  const [returnedTotal, setReturnedTotal] = useState(0);
  const [refundedTotal, setRefundedTotal] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('—');
  const [paymentStatus, setPaymentStatus] = useState('—');
  const [resolvedPurchaseId, setResolvedPurchaseId] = useState('');

  // Return form
  const [isReturnOpen, setIsReturnOpen] = useState(false);
  const [returnQty, setReturnQty] = useState<Record<string, string>>({});
  const [returnReason, setReturnReason] = useState('');
  const [refundMethod, setRefundMethod] = useState<RefundMethod>('CASH');
  const [refundRegisterId, setRefundRegisterId] = useState('');
  const [registers, setRegisters] = useState<Register[]>([]);
  const [isSubmittingReturn, setIsSubmittingReturn] = useState(false);

  // Cancel form
  const [cancelTarget, setCancelTarget] = useState<PurchaseReturnRecord | null>(
    null,
  );
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);

  // The page starts in the loading state; reloads after a return or cancel
  // keep the current view on screen until fresh data arrives.
  const loadPurchase = useCallback(async () => {
    const session = getAuthSession();
    if (!session) {
      router.replace('/signin');
      return;
    }
    if (session.user.role !== 'admin') {
      router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
      return;
    }

    try {
      const purchases = await listPurchases(session.accessToken);
      setError('');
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
        setReturns([]);
        return;
      }

      const row = target as Record<string, unknown>;
      setResolvedPurchaseId(String(row.id));
      setReference(getField(row, ['refNo', 'ref_no', 'reference']));
      setPaymentMethod(getField(row, ['paymentMethod', 'payment_method']));
      setPaymentStatus(getField(row, ['paymentStatus', 'payment_status']));
      setSubTotal(toNumber(row.subTotal ?? row.sub_total ?? row.total));
      setPaidTotal(toNumber(row.paidTotal ?? row.paid_total));
      setReturnedTotal(toNumber(row.returnedTotal));
      setRefundedTotal(toNumber(row.refundedTotal));
      const outstanding = getPurchaseOutstandingAmount(row) ?? 0;
      setOutstandingTotal(outstanding);
      const registerClosed =
        row.isRegisterClosed === true ||
        row.isRegisterClosed === 'true' ||
        row.is_register_closed === true ||
        row.is_register_closed === 'true' ||
        row.isRegisterClosed === 1 ||
        row.is_register_closed === 1;
      setShowSettlementAction(
        !registerClosed &&
          canSettlePurchaseCredit(
            getField(row, ['paymentMethod', 'payment_method'], ''),
            getField(row, ['paymentStatus', 'payment_status'], ''),
            outstanding > 0 ? outstanding : null,
          ),
      );
      setPayments(parsePurchasePayments(row));
      setReturns(parsePurchaseReturns(row));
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
          purchaseItemId: getField(line, ['id'], ''),
          name: itemName,
          purchasePrice,
          qty,
          total,
          returnedQty: toNumber(line.returnedQuantity),
          returnableQty: toNumber(line.returnableQuantity),
          currentStock: toNumber(line.currentStock),
          unit: getField(line, ['unit'], ''),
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
  }, [purchaseId, router]);

  useEffect(() => {
    void Promise.resolve().then(loadPurchase);
  }, [loadPurchase]);

  const formattedTotal = useMemo(
    () => lines.reduce((sum, item) => sum + item.total, 0),
    [lines],
  );

  const hasReturnedLines = lines.some((line) => line.returnedQty > 0);
  const canReturn =
    Boolean(resolvedPurchaseId) &&
    lines.some((line) => line.purchaseItemId && line.returnableQty > 0);

  // Preview at the original purchase price; the server makes the final
  // calculation (including exact remainders on the last units of a line).
  const returnPreview = useMemo(() => {
    let value = 0;
    let invalid = '';
    const selected: Array<{ purchaseItemId: string; quantity: number }> = [];
    for (const line of lines) {
      const raw = (returnQty[line.purchaseItemId] ?? '').trim();
      if (!raw) continue;
      const qty = Number(raw);
      if (!Number.isFinite(qty) || qty < 0) {
        invalid = `Enter a valid quantity for ${line.name}.`;
        continue;
      }
      if (qty === 0) continue;
      if (qty > line.returnableQty) {
        invalid = `Only ${line.returnableQty} of ${line.name} can be returned.`;
        continue;
      }
      const unitValue = line.qty > 0 ? line.total / line.qty : 0;
      value += qty * unitValue;
      selected.push({ purchaseItemId: line.purchaseItemId, quantity: qty });
    }
    value = round3(value);
    const applied = round3(Math.min(value, Math.max(outstandingTotal, 0)));
    const refund = round3(value - applied);
    return { value, applied, refund, selected, invalid };
  }, [lines, returnQty, outstandingTotal]);

  const openRegisters = useMemo(
    () => registers.filter((r) => Boolean(r.occupiedBySessionId)),
    [registers],
  );

  const openReturnForm = async () => {
    setReturnQty({});
    setReturnReason('');
    setRefundMethod('CASH');
    setRefundRegisterId('');
    setIsReturnOpen(true);
    const session = getAuthSession();
    if (!session) return;
    try {
      const { listRegisters } = await import('@/lib/auth/api');
      setRegisters(
        await listRegisters(session.accessToken, session.user.restaurantId),
      );
    } catch {
      setRegisters([]);
    }
  };

  const handleSubmitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    const session = getAuthSession();
    if (!session || !resolvedPurchaseId) return;

    if (returnPreview.invalid) {
      toast.error(returnPreview.invalid);
      return;
    }
    if (returnPreview.selected.length === 0) {
      toast.error('Enter a quantity for at least one item.');
      return;
    }
    const needsRefund = returnPreview.refund > 0;
    if (needsRefund && refundMethod === 'CASH' && !refundRegisterId) {
      toast.error('Select the open register that receives the cash refund.');
      return;
    }

    setIsSubmittingReturn(true);
    try {
      await createPurchaseReturn(session.accessToken, resolvedPurchaseId, {
        lines: returnPreview.selected,
        ...(returnReason.trim() ? { reason: returnReason.trim() } : {}),
        ...(needsRefund
          ? {
              refundMethod,
              ...(refundMethod === 'CASH'
                ? { registerId: refundRegisterId }
                : {}),
            }
          : {}),
      });
      toast.success('Return saved. Stock and balance updated.');
      setIsReturnOpen(false);
      await loadPurchase();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to save the return.',
      );
    } finally {
      setIsSubmittingReturn(false);
    }
  };

  const handleCancelReturn = async () => {
    const session = getAuthSession();
    if (!session || !cancelTarget) return;
    setIsCancelling(true);
    try {
      await cancelPurchaseReturn(session.accessToken, cancelTarget.id, {
        ...(cancelReason.trim() ? { reason: cancelReason.trim() } : {}),
      });
      toast.success('Return cancelled. Stock and balance restored.');
      setCancelTarget(null);
      setCancelReason('');
      await loadPurchase();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to cancel the return.',
      );
    } finally {
      setIsCancelling(false);
    }
  };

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
            {canReturn ? (
              <button
                type="button"
                onClick={() => void openReturnForm()}
                className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                Return Items
              </button>
            ) : null}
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
                {hasReturnedLines ? (
                  <TableCell isHeader className="px-3 py-3 text-right">
                    Returned
                  </TableCell>
                ) : null}
                <TableCell isHeader className="px-3 py-3 text-right">
                  Total Cost
                </TableCell>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
              {lines.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={hasReturnedLines ? 6 : 5}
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
                      {formatMoney(line.purchasePrice)}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-right text-sm text-gray-700 dark:text-gray-300">
                      {line.qty.toLocaleString()}
                    </TableCell>
                    {hasReturnedLines ? (
                      <TableCell className="px-3 py-3 text-right text-sm text-warning-700 dark:text-warning-400">
                        {line.returnedQty > 0
                          ? line.returnedQty.toLocaleString()
                          : '—'}
                      </TableCell>
                    ) : null}
                    <TableCell className="px-3 py-3 text-right text-sm font-medium text-gray-800 dark:text-gray-100">
                      {formatMoney(line.total)}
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
              Total Cost: {formatMoney(formattedTotal)}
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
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
              Returned
            </p>
            <p className="mt-2 text-sm font-semibold text-warning-700 dark:text-warning-400">
              {formatMoney(returnedTotal)}
            </p>
            {refundedTotal > 0 ? (
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Refunded {formatMoney(refundedTotal)}
              </p>
            ) : null}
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

      {returns.length > 0 ? (
        <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
          <div>
            <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              Returns
            </h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Goods sent back to the supplier. Each return first reduces what is
              owed; anything beyond that is refunded.
            </p>
          </div>

          <AdminTableFrame>
            <Table className="divide-y divide-gray-200 dark:divide-gray-700">
              <TableHeader>
                <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  <TableCell isHeader className="px-3 py-3">
                    Date
                  </TableCell>
                  <TableCell isHeader className="px-3 py-3">
                    Items
                  </TableCell>
                  <TableCell isHeader className="px-3 py-3 text-right">
                    Value
                  </TableCell>
                  <TableCell isHeader className="px-3 py-3 text-right">
                    Off balance
                  </TableCell>
                  <TableCell isHeader className="px-3 py-3 text-right">
                    Refund
                  </TableCell>
                  <TableCell isHeader className="px-3 py-3">
                    Status
                  </TableCell>
                  <TableCell isHeader className="px-3 py-3 text-right">
                    Action
                  </TableCell>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                {returns.map((ret) => {
                  const isActive = ret.status === 'ACTIVE';
                  return (
                    <TableRow
                      key={ret.id}
                      className={isActive ? '' : 'opacity-60'}
                    >
                      <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                        <div>
                          {ret.returnDate
                            ? formatDateTimeForDisplay(ret.returnDate)
                            : '—'}
                        </div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">
                          By {ret.createdByName}
                        </div>
                      </TableCell>
                      <TableCell className="px-3 py-3 text-sm text-gray-700 dark:text-gray-200">
                        {ret.lines.map((line, idx) => (
                          <div key={`${ret.id}-${idx}`}>
                            {line.itemName} × {line.quantity.toLocaleString()}
                          </div>
                        ))}
                        {ret.reason ? (
                          <div className="text-xs text-gray-500 dark:text-gray-400">
                            {ret.reason}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right text-sm font-medium text-gray-800 dark:text-gray-100">
                        {formatMoney(ret.totalValue)}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right text-sm text-gray-700 dark:text-gray-300">
                        {formatMoney(ret.appliedToOutstanding)}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right text-sm text-gray-700 dark:text-gray-300">
                        <div>{formatMoney(ret.refundAmount)}</div>
                        {ret.refundAmount > 0 && ret.refundMethod ? (
                          <div className="text-xs text-gray-500 dark:text-gray-400">
                            {formatPaymentMethodCode(ret.refundMethod)}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-sm text-gray-700 dark:text-gray-200">
                        <div>{humanizeCodeLabel(ret.status)}</div>
                        {!isActive && ret.cancelReason ? (
                          <div className="text-xs text-gray-500 dark:text-gray-400">
                            {ret.cancelReason}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right">
                        {isActive ? (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelReason('');
                              setCancelTarget(ret);
                            }}
                            className="rounded-md border border-error-300 px-2.5 py-1 text-xs text-error-600 hover:bg-error-50 dark:border-error-500/40 dark:text-error-400 dark:hover:bg-error-500/10"
                          >
                            Cancel
                          </button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </AdminTableFrame>
        </section>
      ) : null}

      <Modal
        isOpen={isReturnOpen}
        onClose={() => {
          if (!isSubmittingReturn) setIsReturnOpen(false);
        }}
        className="w-full max-w-2xl p-5 sm:p-6"
      >
        <form onSubmit={handleSubmitReturn} className="space-y-5">
          <div>
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              Return Items to Supplier
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Only unsold stock can be returned. Items are valued at their
              original purchase price.
            </p>
          </div>

          <AdminTableFrame>
            <Table className="divide-y divide-gray-200 dark:divide-gray-700">
              <TableHeader>
                <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  <TableCell isHeader className="px-3 py-2">
                    Item
                  </TableCell>
                  <TableCell isHeader className="px-3 py-2 text-right">
                    Can return
                  </TableCell>
                  <TableCell isHeader className="px-3 py-2 text-right">
                    Return qty
                  </TableCell>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                {lines
                  .filter((line) => line.purchaseItemId)
                  .map((line) => (
                    <TableRow key={line.purchaseItemId}>
                      <TableCell className="px-3 py-2 text-sm text-gray-800 dark:text-gray-100">
                        <div>{line.name}</div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">
                          Bought {line.qty.toLocaleString()}
                          {line.returnedQty > 0
                            ? ` · returned ${line.returnedQty.toLocaleString()}`
                            : ''}{' '}
                          · in stock {line.currentStock.toLocaleString()}
                          {line.unit ? ` ${line.unit}` : ''}
                        </div>
                      </TableCell>
                      <TableCell className="px-3 py-2 text-right text-sm text-gray-700 dark:text-gray-300">
                        {line.returnableQty.toLocaleString()}
                      </TableCell>
                      <TableCell className="px-3 py-2 text-right">
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={line.returnableQty}
                          step="any"
                          disabled={line.returnableQty <= 0}
                          value={returnQty[line.purchaseItemId] ?? ''}
                          onChange={(e) =>
                            setReturnQty((prev) => ({
                              ...prev,
                              [line.purchaseItemId]: e.target.value,
                            }))
                          }
                          className={qtyInputClass}
                          aria-label={`Return quantity for ${line.name}`}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </AdminTableFrame>

          <div className="space-y-1 rounded-xl border border-gray-200 p-3 text-sm dark:border-gray-700">
            <div className="flex justify-between gap-3 text-gray-700 dark:text-gray-300">
              <span>Return value</span>
              <span className="font-semibold text-gray-900 dark:text-white">
                {formatMoney(returnPreview.value)}
              </span>
            </div>
            <div className="flex justify-between gap-3 text-gray-600 dark:text-gray-400">
              <span>Taken off the balance owed</span>
              <span>{formatMoney(returnPreview.applied)}</span>
            </div>
            <div className="flex justify-between gap-3 text-gray-600 dark:text-gray-400">
              <span>Refunded by the supplier</span>
              <span>{formatMoney(returnPreview.refund)}</span>
            </div>
          </div>

          {returnPreview.refund > 0 ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm text-gray-700 dark:text-gray-300">
                <span>Refund method</span>
                <select
                  value={refundMethod}
                  onChange={(e) =>
                    setRefundMethod(e.target.value as RefundMethod)
                  }
                  className={selectClass}
                >
                  <option value="CASH">Cash</option>
                  <option value="BANK_TRANSFER">Bank transfer</option>
                </select>
              </label>
              {refundMethod === 'CASH' ? (
                <label className="space-y-1 text-sm text-gray-700 dark:text-gray-300">
                  <span>Into register</span>
                  <select
                    value={refundRegisterId}
                    onChange={(e) => setRefundRegisterId(e.target.value)}
                    className={selectClass}
                  >
                    <option value="">Select an open register</option>
                    {registers.map((r) => (
                      <option
                        key={r.id}
                        value={r.id}
                        disabled={!r.occupiedBySessionId}
                      >
                        {r.name} {r.occupiedBySessionId ? '(Open)' : '(Closed)'}
                      </option>
                    ))}
                  </select>
                  {openRegisters.length === 0 ? (
                    <span className="block text-xs text-error-600 dark:text-error-400">
                      No register is open. Open one or choose bank transfer.
                    </span>
                  ) : null}
                </label>
              ) : null}
            </div>
          ) : null}

          <label className="block space-y-1 text-sm text-gray-700 dark:text-gray-300">
            <span>Reason (optional)</span>
            <textarea
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              maxLength={500}
              rows={2}
              className="w-full rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
              placeholder="e.g. Not selling, supplier agreed to take back"
            />
          </label>

          {returnPreview.invalid ? (
            <p className="text-sm text-error-600 dark:text-error-400">
              {returnPreview.invalid}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsReturnOpen(false)}
              disabled={isSubmittingReturn}
            >
              Close
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={
                isSubmittingReturn ||
                returnPreview.selected.length === 0 ||
                Boolean(returnPreview.invalid)
              }
            >
              {isSubmittingReturn ? 'Saving...' : 'Save Return'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(cancelTarget)}
        onClose={() => {
          if (!isCancelling) setCancelTarget(null);
        }}
        className="w-full max-w-lg p-5 sm:p-6"
      >
        <div className="space-y-4">
          <div>
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              Cancel this return?
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              The stock goes back into inventory and the{' '}
              {formatMoney(cancelTarget?.appliedToOutstanding ?? 0)} taken off
              the balance is owed again.
              {cancelTarget && cancelTarget.refundAmount > 0
                ? ` The ${formatMoney(cancelTarget.refundAmount)} refund is reversed.`
                : ''}
            </p>
          </div>
          <label className="block space-y-1 text-sm text-gray-700 dark:text-gray-300">
            <span>Reason (optional)</span>
            <textarea
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              maxLength={500}
              rows={2}
              className="w-full rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCancelTarget(null)}
              disabled={isCancelling}
            >
              Keep Return
            </Button>
            <Button
              size="sm"
              onClick={() => void handleCancelReturn()}
              disabled={isCancelling}
            >
              {isCancelling ? 'Cancelling...' : 'Cancel Return'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
