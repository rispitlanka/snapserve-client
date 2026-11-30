'use client';

import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { getAuthSession } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import {
  createAdjustment,
  deleteAdjustment,
  listAdjustments,
  type PayrollAdjustment,
} from '@/lib/payroll';
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';

const LABEL_SUGGESTIONS = [
  'Festival bonus',
  'Incentive',
  'Attendance bonus',
  'Fine',
  'Breakage / damage',
  'Uniform',
  'Correction from last month',
];

type Props = {
  month: string;
  employees: { id: string; fullName: string; employeeCode: string }[];
  editable: boolean;
  /** Called after a change so the run can be regenerated. */
  onChanged: () => Promise<void>;
};

/** One-off bonuses and deductions for the month, shown on the run page. */
export default function AdjustmentsPanel({
  month,
  employees,
  editable,
  onChanged,
}: Props) {
  const [items, setItems] = useState<PayrollAdjustment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState({
    employeeId: '',
    kind: 'ADDITION' as 'ADDITION' | 'DEDUCTION',
    label: '',
    amount: '',
    epfLiable: false,
  });

  const load = useCallback(async () => {
    const session = getAuthSession();
    if (!session) return;
    try {
      setItems(await listAdjustments(session.accessToken, month));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load.');
    } finally {
      setIsLoading(false);
    }
  }, [month]);

  useEffect(() => {
    const init = async () => {
      await load();
    };
    void init();
  }, [load]);

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    const amount = Number(form.amount);
    if (!form.employeeId) return toast.error('Choose an employee.');
    if (!form.label.trim()) return toast.error('Enter what it is for.');
    if (!Number.isFinite(amount) || amount <= 0) {
      return toast.error('Enter an amount above zero.');
    }
    const session = getAuthSession();
    if (!session) return;
    setIsSaving(true);
    try {
      await createAdjustment(session.accessToken, {
        employeeId: form.employeeId,
        periodMonth: month,
        kind: form.kind,
        label: form.label.trim(),
        amount: Math.round(amount * 100) / 100,
        epfLiable: form.kind === 'ADDITION' && form.epfLiable,
      });
      setForm((f) => ({ ...f, label: '', amount: '', epfLiable: false }));
      await load();
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add.');
    } finally {
      setIsSaving(false);
    }
  };

  const remove = async (item: PayrollAdjustment) => {
    if (
      !window.confirm(`Remove “${item.label}” for ${item.employee.fullName}?`)
    ) {
      return;
    }
    const session = getAuthSession();
    if (!session) return;
    setIsSaving(true);
    try {
      await deleteAdjustment(session.accessToken, item.id);
      await load();
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to remove.');
    } finally {
      setIsSaving(false);
    }
  };

  const fieldClass =
    'h-10 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

  return (
    <section className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
      <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
        Bonuses and deductions this month
      </h2>

      {isLoading ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">Loading…</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">None.</p>
      ) : (
        <ul className="divide-y divide-gray-100 text-sm dark:divide-gray-800">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <span className="text-gray-800 dark:text-white/90">
                <span className="font-medium">{item.employee.fullName}</span> ·{' '}
                {item.label}
                {item.epfLiable ? (
                  <span className="ml-1 text-xs text-gray-500">(EPF)</span>
                ) : null}
              </span>
              <span className="flex items-center gap-3">
                <span
                  className={`tabular-nums ${item.kind === 'DEDUCTION' ? 'text-error-600 dark:text-error-400' : 'text-success-600 dark:text-success-400'}`}
                >
                  {item.kind === 'DEDUCTION' ? '−' : '+'}
                  {formatMoney(item.amount)}
                </span>
                {editable ? (
                  <button
                    type="button"
                    onClick={() => void remove(item)}
                    disabled={isSaving}
                    className="text-xs text-gray-500 hover:text-error-500 disabled:opacity-50"
                  >
                    Remove
                  </button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}

      {editable ? (
        <form
          onSubmit={(e) => void add(e)}
          className="grid grid-cols-1 gap-2 border-t border-gray-100 pt-3 sm:grid-cols-2 lg:grid-cols-6 dark:border-gray-800"
        >
          <select
            aria-label="Employee"
            className={`${fieldClass} lg:col-span-2`}
            value={form.employeeId}
            onChange={(e) =>
              setForm((f) => ({ ...f, employeeId: e.target.value }))
            }
          >
            <option value="">Employee</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.fullName} · {e.employeeCode}
              </option>
            ))}
          </select>
          <select
            aria-label="Type"
            className={fieldClass}
            value={form.kind}
            onChange={(e) =>
              setForm((f) => ({
                ...f,
                kind: e.target.value as 'ADDITION' | 'DEDUCTION',
              }))
            }
          >
            <option value="ADDITION">Addition</option>
            <option value="DEDUCTION">Deduction</option>
          </select>
          <label>
            <span className="sr-only">What for</span>
            <Input
              list="adjustment-labels"
              value={form.label}
              onChange={(e) =>
                setForm((f) => ({ ...f, label: e.target.value }))
              }
              placeholder="What for"
              className="h-10!"
            />
            <datalist id="adjustment-labels">
              {LABEL_SUGGESTIONS.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </label>
          <label>
            <span className="sr-only">Amount</span>
            <Input
              type="number"
              inputMode="decimal"
              min="0"
              step={0.01}
              value={form.amount}
              onChange={(e) =>
                setForm((f) => ({ ...f, amount: e.target.value }))
              }
              placeholder="Rs."
              className="h-10!"
            />
          </label>
          <Button type="submit" size="sm" disabled={isSaving}>
            Add
          </Button>
          {form.kind === 'ADDITION' ? (
            <label className="flex items-center gap-2 text-xs text-gray-600 sm:col-span-2 lg:col-span-6 dark:text-gray-400">
              <input
                type="checkbox"
                checked={form.epfLiable}
                onChange={(e) =>
                  setForm((f) => ({ ...f, epfLiable: e.target.checked }))
                }
              />
              Counts for EPF/ETF (ask your accountant; most one-off bonuses
              don’t)
            </label>
          ) : null}
        </form>
      ) : null}
    </section>
  );
}
