'use client';

import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import {
  ADVANCE_SOURCE_LABELS,
  describeRegister,
  drawerShortfall,
  listOpenRegisters,
  type AdvanceSource,
  type OpenRegister,
} from '@/lib/advances';
import { getAuthSession } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { useEffect, useState } from 'react';

type Props = {
  title: string;
  amount: number;
  description: React.ReactNode;
  confirmLabel: string;
  onClose: () => void;
  onConfirm: (source: AdvanceSource, registerId?: string) => Promise<void>;
};

const SOURCES: AdvanceSource[] = ['BANK', 'REGISTER_CASH', 'OTHER'];

/**
 * Asks where money is paid from (open register / bank / other), then
 * confirms. Used for paying salaries and for the EPF/ETF payment.
 */
export default function PaymentSourceModal({
  title,
  amount,
  description,
  confirmLabel,
  onClose,
  onConfirm,
}: Props) {
  const [registers, setRegisters] = useState<OpenRegister[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [source, setSource] = useState<AdvanceSource>('BANK');
  const [registerId, setRegisterId] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      const session = getAuthSession();
      if (!session) return;
      try {
        const regs = await listOpenRegisters(session.accessToken);
        setRegisters(regs);
        const usable = regs.filter((r) => r.cashInDrawer >= amount);
        if (usable.length === 1) setRegisterId(usable[0].registerId);
      } catch {
        // Bank and other still work without the register list.
      } finally {
        setIsLoading(false);
      }
    };
    void load();
  }, [amount]);

  const selectedRegister = registers.find((r) => r.registerId === registerId);

  const confirm = async () => {
    setError('');
    if (source === 'REGISTER_CASH' && !registerId) {
      setError('Choose the register the cash comes from.');
      return;
    }
    const shortfall =
      source === 'REGISTER_CASH'
        ? drawerShortfall(selectedRegister, amount)
        : null;
    if (shortfall) {
      setError(shortfall);
      return;
    }
    setIsSaving(true);
    try {
      await onConfirm(
        source,
        source === 'REGISTER_CASH' ? registerId : undefined,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save.');
      setIsSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} className="max-w-md p-4 sm:p-6">
      <div className="space-y-5">
        <div>
          <h2 className="text-xl font-semibold text-gray-800 dark:text-white/90">
            {title}
          </h2>
          <p className="mt-2 text-2xl font-semibold text-gray-800 tabular-nums dark:text-white/90">
            Rs. {formatMoney(amount)}
          </p>
          <div className="mt-2 text-sm text-gray-500 dark:text-gray-400">
            {description}
          </div>
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-400">
            Paid from
          </legend>
          <div className="flex flex-wrap gap-2">
            {SOURCES.map((s) => {
              const unavailable =
                s === 'REGISTER_CASH' && !isLoading && registers.length === 0;
              return (
                <label
                  key={s}
                  className={`flex cursor-pointer items-center rounded-lg border px-3 py-2 text-sm ${
                    source === s
                      ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-400'
                      : 'border-gray-200 text-gray-700 dark:border-gray-700 dark:text-gray-300'
                  } ${unavailable ? 'cursor-not-allowed opacity-50' : ''}`}
                >
                  <input
                    type="radio"
                    name="pay-source"
                    className="sr-only"
                    checked={source === s}
                    disabled={unavailable}
                    onChange={() => setSource(s)}
                  />
                  {ADVANCE_SOURCE_LABELS[s]}
                </label>
              );
            })}
          </div>
        </fieldset>

        {source === 'REGISTER_CASH' ? (
          <div>
            <select
              aria-label="Register"
              className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
              value={registerId}
              onChange={(e) => setRegisterId(e.target.value)}
            >
              <option value="">Choose an open register</option>
              {registers.map((r) => (
                <option
                  key={r.registerId}
                  value={r.registerId}
                  disabled={amount > r.cashInDrawer}
                >
                  {describeRegister(r)}
                  {amount > r.cashInDrawer ? ' — not enough cash' : ''}
                </option>
              ))}
            </select>
            {drawerShortfall(selectedRegister, amount) ? (
              <p className="mt-1 text-xs text-error-500">
                {drawerShortfall(selectedRegister, amount)}
              </p>
            ) : (
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                The cashier’s expected cash at closing goes down by this amount.
              </p>
            )}
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm text-error-500">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={onClose}
            disabled={isSaving}
          >
            Cancel
          </Button>
          <Button size="sm" onClick={() => void confirm()} disabled={isSaving}>
            {isSaving ? 'Saving…' : confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
