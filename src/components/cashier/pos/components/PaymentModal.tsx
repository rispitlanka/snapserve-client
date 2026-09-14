'use client';

import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { CheckCircleIcon } from '@/icons';
import AccountBalanceRoundedIcon from '@mui/icons-material/AccountBalanceRounded';
import AttachMoneyRoundedIcon from '@mui/icons-material/AttachMoneyRounded';
import CreditCardRoundedIcon from '@mui/icons-material/CreditCardRounded';
import CreditScoreRoundedIcon from '@mui/icons-material/CreditScoreRounded';
import type { SvgIconComponent } from '@mui/icons-material';
import { formatCurrencyAmount, formatLkr, formatMoney } from '@/lib/format';
import { useEffect, useMemo, useState } from 'react';
import type { PaymentMethod, SplitPaymentLine } from '../state/pos.types';

const PAYMENT_METHODS = [
  'CASH',
  'CARD',
  'BANK_TRANSFER',
  'CREDIT',
] as const satisfies readonly PaymentMethod[];

const PAYMENT_METHOD_META: Record<
  PaymentMethod,
  { label: string; Icon: SvgIconComponent }
> = {
  CASH: { label: 'Cash', Icon: AttachMoneyRoundedIcon },
  CARD: { label: 'Card', Icon: CreditCardRoundedIcon },
  BANK_TRANSFER: { label: 'Bank Transfer', Icon: AccountBalanceRoundedIcon },
  CREDIT: { label: 'Credit', Icon: CreditScoreRoundedIcon },
};

function createInitialPaymentAmounts(
  total: number,
): Record<PaymentMethod, string> {
  return {
    CASH: formatCurrencyAmount(total > 0 ? total : 0),
    CARD: formatCurrencyAmount(0),
    BANK_TRANSFER: formatCurrencyAmount(0),
    CREDIT: formatCurrencyAmount(0),
  };
}

type PaymentModalProps = {
  isOpen: boolean;
  total: number;
  isSubmitting: boolean;
  onClose: () => void;
  onPay: (payments: SplitPaymentLine[]) => void;
  showDeliveryChargeToggle?: boolean;
  deliveryChargeAmount?: number;
  includeDeliveryChargeInSale?: boolean;
  onIncludeDeliveryChargeInSaleChange?: (include: boolean) => void;
};

export default function PaymentModal({
  isOpen,
  total,
  isSubmitting,
  onClose,
  onPay,
  showDeliveryChargeToggle = false,
  deliveryChargeAmount = 0,
  includeDeliveryChargeInSale = true,
  onIncludeDeliveryChargeInSaleChange,
}: PaymentModalProps) {
  const [paymentAmounts, setPaymentAmounts] = useState<
    Record<PaymentMethod, string>
  >(() => createInitialPaymentAmounts(total));
  const [preferredPaymentMethod, setPreferredPaymentMethod] =
    useState<PaymentMethod>('CASH');

  useEffect(() => {
    if (!isOpen) return;
    const handle = setTimeout(() => {
      setPaymentAmounts(createInitialPaymentAmounts(total));
      setPreferredPaymentMethod('CASH');
    }, 0);
    return () => clearTimeout(handle);
  }, [isOpen, total]);

  const paymentSummary = useMemo(() => {
    const parsedRows = PAYMENT_METHODS.map((method) => {
      const amount = Number(paymentAmounts[method]);
      return {
        method,
        amountValue: Number.isFinite(amount) ? Math.max(0, amount) : 0,
      };
    });
    const collectedRows = parsedRows.filter(
      (row) => row.method !== 'CREDIT' && row.amountValue > 0,
    );
    const totalPaid = collectedRows.reduce(
      (sum, row) => sum + row.amountValue,
      0,
    );
    const outstanding = Math.max(0, total - totalPaid);
    const overPaid = Math.max(0, totalPaid - total);
    const isBalanced = total <= 0 || Math.abs(totalPaid - total) <= 0.01;
    const hasCreditBalance = outstanding > 0.01;
    return {
      parsedRows,
      collectedRows,
      totalPaid,
      outstanding,
      overPaid,
      isBalanced,
      hasCreditBalance,
    };
  }, [paymentAmounts, total]);

  const selectPreferredPaymentMethod = (method: PaymentMethod) => {
    setPreferredPaymentMethod(method);
    if (method === 'CREDIT') {
      setPaymentAmounts({
        CASH: formatCurrencyAmount(0),
        CARD: formatCurrencyAmount(0),
        BANK_TRANSFER: formatCurrencyAmount(0),
        CREDIT: formatCurrencyAmount(0),
      });
      return;
    }
    setPaymentAmounts({
      CASH:
        method === 'CASH'
          ? formatCurrencyAmount(total > 0 ? total : 0)
          : formatCurrencyAmount(0),
      CARD:
        method === 'CARD'
          ? formatCurrencyAmount(total > 0 ? total : 0)
          : formatCurrencyAmount(0),
      BANK_TRANSFER:
        method === 'BANK_TRANSFER'
          ? formatCurrencyAmount(total > 0 ? total : 0)
          : formatCurrencyAmount(0),
      CREDIT: formatCurrencyAmount(0),
    });
  };

  const updatePaymentAmount = (method: PaymentMethod, amount: string) => {
    if (method === 'CREDIT') return;
    setPaymentAmounts((prev) => ({ ...prev, [method]: amount }));
    if (Number(amount) > 0) {
      setPreferredPaymentMethod(method);
    }
  };

  const validationMessage = (() => {
    if (paymentSummary.overPaid > 0.01) {
      return `Paid amount exceeds total by ${formatLkr(paymentSummary.overPaid)}.`;
    }
    if (
      total > 0 &&
      paymentSummary.totalPaid <= 0 &&
      preferredPaymentMethod !== 'CREDIT'
    ) {
      return `Payment total must equal '${formatMoney(total)}' to complete sale.`;
    }
    if (
      total > 0 &&
      paymentSummary.totalPaid > 0 &&
      !paymentSummary.isBalanced &&
      !paymentSummary.hasCreditBalance
    ) {
      return `Payment total must equal '${formatMoney(total)}' to complete sale.`;
    }
    return null;
  })();

  const canComplete =
    !isSubmitting &&
    paymentSummary.overPaid <= 0.01 &&
    (total <= 0 ||
      paymentSummary.isBalanced ||
      paymentSummary.hasCreditBalance ||
      preferredPaymentMethod === 'CREDIT');

  const completeLabel = paymentSummary.hasCreditBalance
    ? 'Complete Sale as Credit'
    : 'Complete Sale';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      className="mx-4 max-w-2xl p-5 sm:p-6 dark:bg-gray-900"
    >
      <h3 className="text-xl font-semibold text-gray-900 dark:text-white">
        Payment
      </h3>

      <div className="mt-4 text-center">
        <p className="text-2xl font-bold tracking-tight text-brand-700 dark:text-brand-300 sm:text-3xl">
          Total: {formatLkr(total)}
        </p>
        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
          Select a primary method for the full amount, or enter split amounts
          below.
        </p>
      </div>

      {showDeliveryChargeToggle && deliveryChargeAmount > 0 ? (
        <div className="mt-4 rounded-xl border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800/60">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 text-left">
              <p className="text-sm font-semibold text-gray-900 dark:text-white">
                Add Delivery Charge to Sale
              </p>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                Delivery charge: {formatLkr(deliveryChargeAmount)}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={includeDeliveryChargeInSale}
              onClick={() =>
                onIncludeDeliveryChargeInSaleChange?.(
                  !includeDeliveryChargeInSale,
                )
              }
              className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition ${
                includeDeliveryChargeInSale
                  ? 'bg-brand-500'
                  : 'bg-gray-300 dark:bg-gray-600'
              }`}
            >
              <span
                className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition ${
                  includeDeliveryChargeInSale
                    ? 'translate-x-7'
                    : 'translate-x-1'
                }`}
              />
            </button>
          </div>
          <p className="mt-2 text-xs text-gray-600 dark:text-gray-300">
            {includeDeliveryChargeInSale
              ? 'Delivery charge is included in the sale total and POS payment.'
              : 'Delivery charge is excluded from POS payment — collect it separately via the delivery person. It will still appear on the bill.'}
          </p>
        </div>
      ) : null}

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {PAYMENT_METHODS.map((method) => {
          const selected = preferredPaymentMethod === method;
          const meta = PAYMENT_METHOD_META[method];
          const MethodIcon = meta.Icon;
          const isCredit = method === 'CREDIT';

          return (
            <div key={method} className="min-w-0 space-y-2">
              <button
                type="button"
                onClick={() => selectPreferredPaymentMethod(method)}
                className={`flex min-h-12 w-full flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-center transition ${
                  selected
                    ? 'border-brand-400 bg-brand-50 text-brand-700 shadow-sm ring-2 ring-brand-300/50 dark:border-brand-500 dark:bg-brand-500/15 dark:text-brand-300'
                    : 'border-gray-200 bg-white text-gray-700 hover:border-brand-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200'
                }`}
              >
                <MethodIcon className="!text-[22px]" />
                <span className="text-xs font-semibold leading-tight sm:text-sm">
                  {meta.label}
                </span>
              </button>

              {isCredit ? (
                <div className="flex h-11 items-center justify-center rounded-xl border border-amber-300 bg-amber-50 px-2 text-center text-sm font-semibold text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
                  {formatLkr(paymentSummary.outstanding)}
                </div>
              ) : (
                <Input
                  type="number"
                  min="0"
                  step={0.01}
                  value={paymentAmounts[method]}
                  onChange={(event) =>
                    updatePaymentAmount(method, event.target.value)
                  }
                  placeholder={formatLkr(0)}
                  className={`h-11! px-2 text-center text-sm! ${
                    selected
                      ? 'border-brand-400 ring-1 ring-brand-300/40 dark:border-brand-500'
                      : ''
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-5 rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800/70">
        <div className="flex items-center justify-between text-sm">
          <span className="text-gray-500 dark:text-gray-400">Total Paid</span>
          <span className="text-base font-bold text-brand-700 dark:text-brand-300">
            {formatLkr(paymentSummary.totalPaid)}
          </span>
        </div>
        <div className="mt-2 flex items-center justify-between text-sm">
          <span className="text-gray-500 dark:text-gray-400">
            Outstanding / Credit
          </span>
          <span className="font-semibold text-gray-900 dark:text-gray-100">
            {formatLkr(paymentSummary.outstanding)}
          </span>
        </div>
        {paymentSummary.hasCreditBalance ? (
          <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
            The unpaid amount will be saved as a credit balance.
          </p>
        ) : null}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
        <Button
          type="button"
          startIcon={<CheckCircleIcon fontSize="small" />}
          onClick={() =>
            onPay(
              paymentSummary.collectedRows.map((row) => ({
                method: row.method,
                amount: row.amountValue,
              })),
            )
          }
          disabled={!canComplete}
        >
          {isSubmitting ? 'Saving...' : completeLabel}
        </Button>
      </div>

      {validationMessage ? (
        <p className="mt-3 text-center text-xs font-medium text-error-500 dark:text-error-400">
          {validationMessage}
        </p>
      ) : null}
    </Modal>
  );
}
