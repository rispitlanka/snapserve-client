'use client';

import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import IconActionButton from '@/components/ui/button/IconActionButton';
import { formatLkr } from '@/lib/format';
import { useState } from 'react';

type ExtraCharge = {
  reason: string;
  amount: number;
};

type ExtraChargeModalProps = {
  isOpen: boolean;
  onClose: () => void;
  extraCharges: ExtraCharge[];
  onApplyExtraCharges: (charges: ExtraCharge[]) => void;
};

export default function ExtraChargeModal(props: ExtraChargeModalProps) {
  const { isOpen, onClose, extraCharges, onApplyExtraCharges } = props;

  const [list, setList] = useState<ExtraCharge[]>(extraCharges);
  const [reasonInput, setReasonInput] = useState('');
  const [amountInput, setAmountInput] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedReason = reasonInput.trim();
    const amountVal = Number(amountInput);

    if (!trimmedReason) return;
    if (Number.isNaN(amountVal) || amountVal <= 0) return;

    setList((prev) => [...prev, { reason: trimmedReason, amount: amountVal }]);
    setReasonInput('');
    setAmountInput('');
  };

  const handleDelete = (index: number) => {
    setList((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSave = () => {
    onApplyExtraCharges(list);
    onClose();
  };

  const totalExtra = list.reduce((sum, item) => sum + item.amount, 0);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      className="mx-4 max-w-lg p-5 dark:bg-gray-900"
    >
      <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">
        Extra Charges
      </h3>
      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
        Add custom extra fees (e.g. packaging fee, delivery charge) to this
        order.
      </p>

      {/* Applied Charges List */}
      <div className="mt-4 max-h-48 overflow-y-auto space-y-2 rounded-lg border border-gray-100 p-2 dark:border-gray-800">
        {list.length === 0 ? (
          <p className="text-center py-4 text-sm text-gray-400 dark:text-gray-500 italic">
            No extra charges added yet.
          </p>
        ) : (
          list.map((item, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between rounded-md bg-gray-50 p-2 dark:bg-gray-800/50"
            >
              <div className="min-w-0 flex-1 pr-2">
                <p className="truncate text-sm font-medium text-gray-700 dark:text-gray-300">
                  {item.reason}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {formatLkr(item.amount)}
                </p>
              </div>
              <IconActionButton
                action="delete"
                label="Delete charge"
                onClick={() => handleDelete(idx)}
                className="shrink-0"
              />
            </div>
          ))
        )}
      </div>

      {list.length > 0 ? (
        <div className="mt-2 flex justify-between px-2 text-sm font-semibold text-gray-700 dark:text-gray-300">
          <span>Total Extra Charges</span>
          <span>{formatLkr(totalExtra)}</span>
        </div>
      ) : null}

      {/* Add New Charge Form */}
      <form
        onSubmit={handleAdd}
        className="mt-4 border-t border-gray-200 pt-4 dark:border-gray-800"
      >
        <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">
          Add New Charge
        </h4>
        <div className="grid grid-cols-[1fr_120px_auto] gap-2 items-end">
          <div>
            <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
              Reason
            </label>
            <Input
              type="text"
              value={reasonInput}
              onChange={(e) => setReasonInput(e.target.value)}
              placeholder="e.g. Delivery Fee"
              className="h-10!"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">
              Amount (LKR)
            </label>
            <Input
              type="number"
              min="0.01"
              step={0.01}
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="0.00"
              className="h-10!"
            />
          </div>
          <Button
            type="submit"
            className="h-10 px-4 bg-brand-500 text-white hover:bg-brand-600 font-medium"
            disabled={!reasonInput.trim() || !amountInput}
          >
            Add
          </Button>
        </div>
      </form>

      {/* Action Buttons */}
      <div className="mt-6 flex justify-end gap-3 border-t border-gray-200 pt-4 dark:border-gray-800">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          className="min-w-20 border-gray-300 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
        >
          Cancel
        </Button>
        <Button
          type="button"
          onClick={handleSave}
          className="min-w-20 bg-brand-500 text-white hover:bg-brand-600"
        >
          Save
        </Button>
      </div>
    </Modal>
  );
}
