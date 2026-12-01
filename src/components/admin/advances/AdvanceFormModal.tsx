'use client';

import Label from '@/components/form/Label';
import SearchableSelect from '@/components/form/SearchableSelect';
import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import {
  ADVANCE_SOURCE_LABELS,
  RECOVERY_MODE_LABELS,
  createAdvance,
  describeRegister,
  drawerShortfall,
  listOpenRegisters,
  newIdempotencyKey,
  type Advance,
  type AdvanceRecoveryMode,
  type AdvanceSource,
  type OpenRegister,
} from '@/lib/advances';
import { todayLocal } from '@/lib/attendance';
import { getAuthSession } from '@/lib/auth';
import { listEmployees, type EmployeeListRow } from '@/lib/employees';
import { formatMoney } from '@/lib/format';
import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type Props = {
  /** Fixed employee (from the profile page); omit to choose one. */
  employee?: { id: string; fullName: string };
  onClose: () => void;
  onSaved: (advance: Advance) => void;
};

const SOURCES: AdvanceSource[] = ['REGISTER_CASH', 'BANK', 'OTHER'];
const MODES: AdvanceRecoveryMode[] = [
  'FULL_NEXT_PAYROLL',
  'MONTHLY_INSTALLMENT',
];

/**
 * Give an advance. Saving also creates the matching "Salary advances"
 * expense; cash from a register is deducted at that register's close.
 * Mounted fresh each time it opens.
 */
export default function AdvanceFormModal({
  employee,
  onClose,
  onSaved,
}: Props) {
  // One key per form: a retry after a timeout reuses it, so the server
  // returns the first advance instead of paying twice.
  const [idempotencyKey] = useState(newIdempotencyKey);
  const [employees, setEmployees] = useState<EmployeeListRow[]>([]);
  const [registers, setRegisters] = useState<OpenRegister[]>([]);
  const [isLoadingOptions, setIsLoadingOptions] = useState(true);

  const [employeeId, setEmployeeId] = useState(employee?.id ?? '');
  const [date, setDate] = useState(todayLocal);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [source, setSource] = useState<AdvanceSource>('REGISTER_CASH');
  const [registerId, setRegisterId] = useState('');
  const [recoveryMode, setRecoveryMode] =
    useState<AdvanceRecoveryMode>('FULL_NEXT_PAYROLL');
  const [installment, setInstallment] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const presetEmployeeId = employee?.id;

  useEffect(() => {
    const loadOptions = async () => {
      const session = getAuthSession();
      if (!session) return;
      try {
        const [regs, emps] = await Promise.all([
          listOpenRegisters(session.accessToken),
          presetEmployeeId
            ? Promise.resolve([] as EmployeeListRow[])
            : listEmployees(session.accessToken, { status: 'ACTIVE' }),
        ]);
        setRegisters(regs);
        setEmployees(emps);
        if (regs.length === 1) setRegisterId(regs[0].registerId);
        if (regs.length === 0) setSource('BANK');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load.');
      } finally {
        setIsLoadingOptions(false);
      }
    };
    void loadOptions();
  }, [presetEmployeeId]);

  const employeeOptions = useMemo(
    () =>
      employees.map((e) => ({
        value: e.id,
        label: `${e.fullName} · ${e.employeeCode} · ${e.designation}`,
      })),
    [employees],
  );

  const selected = employees.find((e) => e.id === employeeId);
  const selectedRegister = registers.find((r) => r.registerId === registerId);
  const isCash = source === 'REGISTER_CASH';
  const today = todayLocal();
  const amountNum = Number(amount);
  const installmentNum = Number(installment);
  const months =
    recoveryMode === 'MONTHLY_INSTALLMENT' &&
    amountNum > 0 &&
    installmentNum > 0
      ? Math.ceil(amountNum / installmentNum)
      : null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!employeeId) return setError('Choose an employee.');
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      return setError('Enter an amount above zero.');
    }
    if (isCash && !registerId) return setError('Choose the register.');
    const shortfall = isCash
      ? drawerShortfall(selectedRegister, amountNum)
      : null;
    if (shortfall) return setError(shortfall);
    if (!isCash && (!date || date > today)) {
      return setError('Choose a date that is today or earlier.');
    }
    if (recoveryMode === 'MONTHLY_INSTALLMENT') {
      if (!Number.isFinite(installmentNum) || installmentNum <= 0) {
        return setError('Enter the amount to recover each month.');
      }
      if (installmentNum > amountNum) {
        return setError('The monthly amount cannot be more than the advance.');
      }
    }

    const session = getAuthSession();
    if (!session) return setError('Your session has ended. Sign in again.');

    setIsSaving(true);
    try {
      const advance = await createAdvance(session.accessToken, {
        employeeId,
        date: isCash ? today : date,
        amount: Math.round(amountNum * 100) / 100,
        reason: reason.trim() || undefined,
        source,
        registerId: isCash ? registerId : undefined,
        recoveryMode,
        installmentAmount:
          recoveryMode === 'MONTHLY_INSTALLMENT'
            ? Math.round(installmentNum * 100) / 100
            : undefined,
        idempotencyKey,
      });
      toast.success(
        `Advance of Rs. ${formatMoney(advance.amount)} recorded for ${advance.employee.fullName}.`,
      );
      onSaved(advance);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save.');
    } finally {
      setIsSaving(false);
    }
  };

  const fieldClass =
    'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

  return (
    <Modal isOpen onClose={onClose} className="max-w-lg p-4 sm:p-6">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
        <div>
          <h2 className="text-xl font-semibold text-gray-800 dark:text-white/90">
            Give advance
            {employee ? ` to ${employee.fullName}` : ''}
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Saved as a “Salary advances” expense. Don’t enter it on the Expenses
            page as well.
          </p>
        </div>

        {!employee ? (
          <div>
            <Label htmlFor="adv-employee" required>
              Employee
            </Label>
            <SearchableSelect
              id="adv-employee"
              options={employeeOptions}
              value={employeeId}
              onChange={setEmployeeId}
              placeholder={isLoadingOptions ? 'Loading…' : 'Choose an employee'}
              searchPlaceholder="Search name or code"
              emptyMessage="No active employees"
              disabled={isLoadingOptions}
            />
            {selected && selected.advanceBalance > 0 ? (
              <p className="mt-1 text-xs text-warning-600 dark:text-warning-400">
                Already owes Rs. {formatMoney(selected.advanceBalance)} from
                earlier advances.
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="adv-amount" required>
              Amount (Rs.)
            </Label>
            <Input
              id="adv-amount"
              type="number"
              inputMode="decimal"
              min="0"
              step={0.01}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="adv-date" required>
              Date given
            </Label>
            <Input
              id="adv-date"
              type="date"
              value={isCash ? today : date}
              max={today}
              disabled={isCash}
              onChange={(e) => setDate(e.target.value)}
              hint={isCash ? 'Register cash is always today.' : undefined}
            />
          </div>
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-400">
            Paid from
          </legend>
          <div className="flex flex-wrap gap-2">
            {SOURCES.map((s) => (
              <label
                key={s}
                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                  source === s
                    ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-400'
                    : 'border-gray-200 text-gray-700 dark:border-gray-700 dark:text-gray-300'
                } ${s === 'REGISTER_CASH' && registers.length === 0 ? 'cursor-not-allowed opacity-50' : ''}`}
              >
                <input
                  type="radio"
                  name="adv-source"
                  className="sr-only"
                  checked={source === s}
                  disabled={s === 'REGISTER_CASH' && registers.length === 0}
                  onChange={() => setSource(s)}
                />
                {ADVANCE_SOURCE_LABELS[s]}
              </label>
            ))}
          </div>
          {!isLoadingOptions && registers.length === 0 ? (
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
              No register is open, so register cash isn’t available.
            </p>
          ) : null}
        </fieldset>

        {isCash ? (
          <div>
            <Label htmlFor="adv-register" required>
              Register
            </Label>
            <select
              id="adv-register"
              className={fieldClass}
              value={registerId}
              onChange={(e) => setRegisterId(e.target.value)}
            >
              <option value="">Choose an open register</option>
              {registers.map((r) => (
                <option
                  key={r.registerId}
                  value={r.registerId}
                  disabled={(amountNum || 0) > r.cashInDrawer}
                >
                  {describeRegister(r)}
                  {(amountNum || 0) > r.cashInDrawer
                    ? ' — not enough cash'
                    : ''}
                </option>
              ))}
            </select>
            {drawerShortfall(selectedRegister, amountNum || 0) ? (
              <p className="mt-1 text-xs text-error-500">
                {drawerShortfall(selectedRegister, amountNum || 0)}
              </p>
            ) : (
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                The cashier’s expected cash at closing goes down by this amount.
              </p>
            )}
          </div>
        ) : null}

        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-400">
            Recover from salary
          </legend>
          <div className="flex flex-wrap gap-4">
            {MODES.map((m) => (
              <label
                key={m}
                className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"
              >
                <input
                  type="radio"
                  name="adv-mode"
                  checked={recoveryMode === m}
                  onChange={() => setRecoveryMode(m)}
                />
                {RECOVERY_MODE_LABELS[m]}
              </label>
            ))}
          </div>
          {recoveryMode === 'MONTHLY_INSTALLMENT' ? (
            <div>
              <Label htmlFor="adv-installment" required>
                Recover each month (Rs.)
              </Label>
              <Input
                id="adv-installment"
                type="number"
                inputMode="decimal"
                min="0"
                step={0.01}
                value={installment}
                onChange={(e) => setInstallment(e.target.value)}
                hint={
                  months
                    ? `About ${months} ${months === 1 ? 'month' : 'months'} to recover.`
                    : undefined
                }
              />
            </div>
          ) : null}
        </fieldset>

        <div>
          <Label htmlFor="adv-reason">Reason (optional)</Label>
          <Input
            id="adv-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Medical, festival, travel…"
          />
        </div>

        {error ? (
          <p role="alert" className="text-sm text-error-500">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onClose}
            disabled={isSaving}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={isSaving || isLoadingOptions}
          >
            {isSaving ? 'Saving…' : 'Give advance'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
