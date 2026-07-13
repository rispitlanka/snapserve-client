import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { formatLkr } from '@/lib/format';
import { useMemo, useState } from 'react';
import {
  computeOrderItemDiscountAmount,
  computeOrderItemNetTotal,
  computePosBillBreakdown,
} from '../state/pos.selectors';
import type { DiscountType } from '../state/pos.types';
import type { OrderItem } from '../types';

type DiscountScope = 'ORDER' | 'ITEM';

type OrderDiscountModalProps = {
  isOpen: boolean;
  onClose: () => void;
  orderItems: OrderItem[];
  subtotal: number;
  discountType: DiscountType;
  discountPercent: number;
  discountFixedAmount: number;
  discountAmount: number;
  discountReason: string;
  onDiscountReasonChange: (value: string) => void;
  onApplyOrderDiscount: (
    type: DiscountType,
    value: number,
    reason: string,
  ) => void;
  onApplyItemDiscount: (
    lineIds: string[],
    type: DiscountType,
    value: number,
    reason: string,
    discountQuantity?: number,
  ) => void;
};

export default function OrderDiscountModal(props: OrderDiscountModalProps) {
  const {
    isOpen,
    onClose,
    orderItems,
    subtotal,
    discountReason,
    onDiscountReasonChange,
    onApplyOrderDiscount,
    onApplyItemDiscount,
  } = props;

  const [scope, setScope] = useState<DiscountScope>('ORDER');
  const [mode, setMode] = useState<DiscountType>('PERCENT');
  const [valueInput, setValueInput] = useState('');
  const [discountQtyInput, setDiscountQtyInput] = useState('1');
  const [selectedLineIds, setSelectedLineIds] = useState<string[]>([]);

  const parsedValue = Number(valueInput);
  const safeValue =
    Number.isFinite(parsedValue) && parsedValue >= 0 ? parsedValue : 0;

  const selectedItems = useMemo(
    () => orderItems.filter((item) => selectedLineIds.includes(item.lineId)),
    [orderItems, selectedLineIds],
  );

  const maxDiscountUnits = useMemo(() => {
    if (selectedItems.length === 0) return 1;
    return Math.max(...selectedItems.map((item) => item.quantity), 1);
  }, [selectedItems]);

  const parsedDiscountQty = Number(discountQtyInput);
  const safeDiscountQty =
    Number.isFinite(parsedDiscountQty) && parsedDiscountQty >= 1
      ? Math.min(Math.floor(parsedDiscountQty), maxDiscountUnits)
      : 1;

  const itemPreviewTotal = useMemo(() => {
    if (scope !== 'ITEM' || selectedLineIds.length === 0) return 0;
    return selectedItems.reduce((sum, item) => {
      const preview =
        mode === 'PERCENT'
          ? computeOrderItemDiscountAmount({
              ...item,
              itemDiscountType: 'PERCENT',
              itemDiscountPercent: Math.min(safeValue, 100),
              itemDiscountAmount: 0,
              itemDiscountQuantity: undefined,
            })
          : computeOrderItemDiscountAmount({
              ...item,
              itemDiscountType: 'AMOUNT',
              itemDiscountPercent: 0,
              itemDiscountAmount: safeValue,
              itemDiscountQuantity: Math.min(safeDiscountQty, item.quantity),
            });
      return sum + preview;
    }, 0);
  }, [
    scope,
    selectedLineIds.length,
    selectedItems,
    mode,
    safeValue,
    safeDiscountQty,
  ]);

  const orderPreview = useMemo(() => {
    if (scope !== 'ORDER') return null;
    return computePosBillBreakdown({
      subtotal,
      discountType: mode,
      discountPercent: mode === 'PERCENT' ? Math.min(safeValue, 100) : 0,
      discountFixedAmount:
        mode === 'AMOUNT' ? Math.min(safeValue, subtotal) : 0,
    });
  }, [scope, subtotal, mode, safeValue]);

  const toggleLine = (lineId: string) => {
    setSelectedLineIds((prev) =>
      prev.includes(lineId)
        ? prev.filter((id) => id !== lineId)
        : [...prev, lineId],
    );
  };

  const handleApply = () => {
    if (safeValue <= 0) return;
    if (scope === 'ORDER') {
      onApplyOrderDiscount(mode, safeValue, discountReason);
    } else if (selectedLineIds.length > 0) {
      onApplyItemDiscount(
        selectedLineIds,
        mode,
        safeValue,
        discountReason,
        mode === 'AMOUNT' ? safeDiscountQty : undefined,
      );
    }
    onClose();
  };

  const showItemFixedQty = scope === 'ITEM' && mode === 'AMOUNT';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      className="mx-4 max-w-lg p-5 dark:bg-gray-900"
    >
      <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">
        Apply Discount
      </h3>
      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
        Apply to the whole order or selected line items.
      </p>

      <div className="mt-4 space-y-3">
        <div className="flex rounded-lg border border-gray-200 p-0.5 dark:border-gray-700">
          {(['ORDER', 'ITEM'] as const).map((entry) => (
            <button
              key={entry}
              type="button"
              onClick={() => setScope(entry)}
              className={`min-h-10 flex-1 rounded-md text-sm font-medium ${
                scope === entry
                  ? 'bg-brand-500 text-white'
                  : 'text-gray-600 dark:text-gray-300'
              }`}
            >
              {entry === 'ORDER' ? 'Whole order' : 'Selected items'}
            </button>
          ))}
        </div>

        {scope === 'ITEM' ? (
          <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-gray-200 p-2 dark:border-gray-700">
            {orderItems.length === 0 ? (
              <p className="text-xs text-gray-500">
                Add items to apply item discounts.
              </p>
            ) : (
              orderItems.map((item) => {
                const checked = selectedLineIds.includes(item.lineId);
                const lineNet = computeOrderItemNetTotal(item);
                return (
                  <label
                    key={item.lineId}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-800"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleLine(item.lineId)}
                      className="h-4 w-4"
                    />
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {item.name}
                      <span className="ml-1 text-xs text-gray-400">
                        ×{item.quantity}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-gray-500">
                      {formatLkr(lineNet)}
                    </span>
                  </label>
                );
              })
            )}
          </div>
        ) : null}

        <div className="flex rounded-lg border border-gray-200 p-0.5 dark:border-gray-700">
          {(['PERCENT', 'AMOUNT'] as const).map((entry) => (
            <button
              key={entry}
              type="button"
              onClick={() => setMode(entry)}
              className={`min-h-10 flex-1 rounded-md text-sm font-medium ${
                mode === entry
                  ? 'bg-brand-500 text-white'
                  : 'text-gray-600 dark:text-gray-300'
              }`}
            >
              {entry === 'PERCENT' ? 'Percentage' : 'Fixed amount'}
            </button>
          ))}
        </div>

        <Input
          type="number"
          value={valueInput}
          onChange={(e) => setValueInput(e.target.value)}
          placeholder={
            mode === 'PERCENT'
              ? 'Enter %'
              : showItemFixedQty
                ? 'Amount per unit (LKR)'
                : 'Enter LKR amount'
          }
          className="h-11!"
        />

        {showItemFixedQty ? (
          <div>
            <Input
              type="number"
              min="1"
              max={String(maxDiscountUnits)}
              value={discountQtyInput}
              onChange={(e) => setDiscountQtyInput(e.target.value)}
              placeholder="Units to discount"
              className="h-11!"
            />
          </div>
        ) : null}

        <Input
          type="text"
          value={discountReason}
          onChange={(e) => onDiscountReasonChange(e.target.value)}
          placeholder="Discount reason (optional)"
          className="h-10!"
        />

        <div className="rounded-lg bg-gray-50 p-3 text-sm dark:bg-gray-800">
          <div className="flex justify-between text-error-500">
            <span>Discount preview</span>
            <span>
              -
              {formatLkr(
                scope === 'ORDER'
                  ? (orderPreview?.discountAmount ?? 0)
                  : itemPreviewTotal,
              )}
            </span>
          </div>
          {scope === 'ORDER' && orderPreview ? (
            <div className="mt-1 flex justify-between font-semibold">
              <span>After discount</span>
              <span>{formatLkr(orderPreview.total)}</span>
            </div>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleApply}
            disabled={
              safeValue <= 0 ||
              (scope === 'ITEM' && selectedLineIds.length === 0) ||
              (showItemFixedQty && safeDiscountQty < 1) ||
              orderItems.length === 0
            }
          >
            Apply {scope === 'ORDER' ? 'order' : 'item'} discount
          </Button>
        </div>
      </div>
    </Modal>
  );
}
