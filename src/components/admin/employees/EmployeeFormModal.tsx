'use client';

import Label from '@/components/form/Label';
import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { getAuthSession } from '@/lib/auth';
import {
  EMPLOYMENT_TYPE_LABELS,
  PAY_TYPE_LABELS,
  createEmployee,
  updateEmployee,
  type Employee,
  type EmployeePayload,
  type EmployeeWithWarnings,
  type EmploymentType,
  type PayType,
} from '@/lib/employees';
import { useState } from 'react';
import toast from 'react-hot-toast';

const MINIMUM_MONTHLY_WAGE = 30000;

const DEFAULT_DESIGNATIONS = [
  'Chef',
  'Cook',
  'Kitchen helper',
  'Waiter',
  'Cashier',
  'Cleaner',
  'Delivery rider',
  'Manager',
];

const selectClass =
  'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

const textareaClass =
  'w-full rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

type FormState = {
  fullName: string;
  designation: string;
  employmentType: EmploymentType;
  joinDate: string;
  payType: PayType;
  basicRate: string;
  epfEnabled: boolean;
  epfNumber: string;
  nic: string;
  phone: string;
  address: string;
  bankName: string;
  bankAccountNo: string;
  emergencyName: string;
  emergencyPhone: string;
  notes: string;
};

const todayLocal = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const emptyForm = (): FormState => ({
  fullName: '',
  designation: '',
  employmentType: 'PERMANENT',
  joinDate: todayLocal(),
  payType: 'MONTHLY',
  basicRate: '',
  epfEnabled: false,
  epfNumber: '',
  nic: '',
  phone: '',
  address: '',
  bankName: '',
  bankAccountNo: '',
  emergencyName: '',
  emergencyPhone: '',
  notes: '',
});

const fromEmployee = (e: Employee): FormState => ({
  fullName: e.fullName,
  designation: e.designation,
  employmentType: e.employmentType,
  joinDate: e.joinDate,
  payType: e.payType,
  basicRate: String(e.basicRate),
  epfEnabled: e.epfEnabled,
  epfNumber: e.epfNumber ?? '',
  nic: e.nic ?? '',
  phone: e.phone ?? '',
  address: e.address ?? '',
  bankName: e.bankName ?? '',
  bankAccountNo: e.bankAccountNo ?? '',
  emergencyName: e.emergencyName ?? '',
  emergencyPhone: e.emergencyPhone ?? '',
  notes: e.notes ?? '',
});

const orNull = (value: string) => (value.trim() ? value.trim() : null);

const RATE_LABEL: Record<PayType, string> = {
  MONTHLY: 'Basic salary per month (Rs.)',
  DAILY: 'Wage per day (Rs.)',
  HOURLY: 'Wage per hour (Rs.)',
};

type EmployeeFormModalProps = {
  isOpen: boolean;
  /** null = add a new employee */
  employee: Employee | null;
  designations: string[];
  onClose: () => void;
  onSaved: (employee: EmployeeWithWarnings) => void;
};

export default function EmployeeFormModal({
  isOpen,
  employee,
  designations,
  onClose,
  onSaved,
}: EmployeeFormModalProps) {
  // Mounted fresh each time it opens, so state starts from the props.
  const [form, setForm] = useState<FormState>(() =>
    employee ? fromEmployee(employee) : emptyForm(),
  );
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const rate = Number(form.basicRate);
  const showMinWageHint =
    form.payType === 'MONTHLY' &&
    form.employmentType !== 'CASUAL' &&
    Number.isFinite(rate) &&
    rate > 0 &&
    rate < MINIMUM_MONTHLY_WAGE;

  const suggestions = Array.from(
    new Set([...designations, ...DEFAULT_DESIGNATIONS]),
  ).sort((a, b) => a.localeCompare(b));

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    if (!form.fullName.trim()) return setError('Enter the employee’s name.');
    if (!form.designation.trim()) return setError('Enter a designation.');
    if (!form.joinDate) return setError('Enter the join date.');
    if (!Number.isFinite(rate) || rate <= 0) {
      return setError('Enter a pay rate above zero.');
    }

    const session = getAuthSession();
    if (!session) return setError('Your session has ended. Sign in again.');

    const payload: EmployeePayload = {
      fullName: form.fullName.trim(),
      designation: form.designation.trim(),
      employmentType: form.employmentType,
      joinDate: form.joinDate,
      payType: form.payType,
      basicRate: Math.round(rate * 100) / 100,
      epfEnabled: form.epfEnabled,
      epfNumber: form.epfEnabled ? orNull(form.epfNumber) : null,
      nic: orNull(form.nic),
      phone: orNull(form.phone),
      address: orNull(form.address),
      bankName: orNull(form.bankName),
      bankAccountNo: orNull(form.bankAccountNo),
      emergencyName: orNull(form.emergencyName),
      emergencyPhone: orNull(form.emergencyPhone),
      notes: orNull(form.notes),
    };

    setIsSaving(true);
    try {
      const saved = employee
        ? await updateEmployee(session.accessToken, employee.id, payload)
        : await createEmployee(session.accessToken, payload);
      toast.success(
        employee
          ? 'Employee updated.'
          : `${saved.fullName} added as ${saved.employeeCode}.`,
      );
      for (const warning of saved.warnings) {
        toast(warning, { icon: '⚠️', duration: 6000 });
      }
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="max-w-3xl p-4 sm:p-6">
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-gray-800 dark:text-white/90">
            {employee ? `Edit ${employee.fullName}` : 'Add employee'}
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {employee
              ? `${employee.employeeCode}. Pay changes apply to payroll runs generated from now on.`
              : 'Staff records are for payroll and attendance. Employees don’t get a login.'}
          </p>
        </div>

        <div className="max-h-[65vh] space-y-6 overflow-y-auto pr-1">
          <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold text-gray-700 dark:text-gray-300">
              Job
            </legend>
            <div className="sm:col-span-2">
              <Label htmlFor="emp-name" required>
                Full name
              </Label>
              <Input
                id="emp-name"
                value={form.fullName}
                onChange={(e) => set('fullName', e.target.value)}
                autoComplete="off"
              />
            </div>
            <div>
              <Label htmlFor="emp-designation" required>
                Designation
              </Label>
              <Input
                id="emp-designation"
                list="emp-designation-options"
                value={form.designation}
                onChange={(e) => set('designation', e.target.value)}
                placeholder="Chef, Waiter, Cleaner…"
                autoComplete="off"
              />
              <datalist id="emp-designation-options">
                {suggestions.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>
            <div>
              <Label htmlFor="emp-type">Employment type</Label>
              <select
                id="emp-type"
                className={selectClass}
                value={form.employmentType}
                onChange={(e) =>
                  set('employmentType', e.target.value as EmploymentType)
                }
              >
                {Object.entries(EMPLOYMENT_TYPE_LABELS).map(
                  ([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ),
                )}
              </select>
            </div>
            <div>
              <Label htmlFor="emp-join" required>
                Join date
              </Label>
              <Input
                id="emp-join"
                type="date"
                value={form.joinDate}
                onChange={(e) => set('joinDate', e.target.value)}
              />
            </div>
          </fieldset>

          <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold text-gray-700 dark:text-gray-300">
              Pay
            </legend>
            <div>
              <Label htmlFor="emp-paytype" required>
                Pay type
              </Label>
              <select
                id="emp-paytype"
                className={selectClass}
                value={form.payType}
                onChange={(e) => set('payType', e.target.value as PayType)}
              >
                {Object.entries(PAY_TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="emp-rate" required>
                {RATE_LABEL[form.payType]}
              </Label>
              <Input
                id="emp-rate"
                type="number"
                inputMode="decimal"
                min="0"
                step={0.01}
                value={form.basicRate}
                onChange={(e) => set('basicRate', e.target.value)}
                hint={
                  showMinWageHint
                    ? `Below the national minimum of Rs. ${MINIMUM_MONTHLY_WAGE.toLocaleString()} a month. You can still save.`
                    : undefined
                }
              />
            </div>
            <label className="flex items-center gap-3 sm:col-span-2">
              <input
                type="checkbox"
                checked={form.epfEnabled}
                onChange={(e) => set('epfEnabled', e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-brand-500"
              />
              <span className="text-sm text-gray-700 dark:text-gray-300">
                Registered for EPF / ETF
              </span>
            </label>
            {form.epfEnabled ? (
              <div>
                <Label htmlFor="emp-epf">EPF number</Label>
                <Input
                  id="emp-epf"
                  value={form.epfNumber}
                  onChange={(e) => set('epfNumber', e.target.value)}
                />
              </div>
            ) : null}
          </fieldset>

          <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold text-gray-700 dark:text-gray-300">
              Personal
            </legend>
            <div>
              <Label htmlFor="emp-nic">NIC</Label>
              <Input
                id="emp-nic"
                value={form.nic}
                onChange={(e) => set('nic', e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="emp-phone">Phone</Label>
              <Input
                id="emp-phone"
                type="tel"
                inputMode="tel"
                value={form.phone}
                onChange={(e) => set('phone', e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="emp-address">Address</Label>
              <Input
                id="emp-address"
                value={form.address}
                onChange={(e) => set('address', e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="emp-em-name">Emergency contact</Label>
              <Input
                id="emp-em-name"
                value={form.emergencyName}
                onChange={(e) => set('emergencyName', e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="emp-em-phone">Emergency phone</Label>
              <Input
                id="emp-em-phone"
                type="tel"
                inputMode="tel"
                value={form.emergencyPhone}
                onChange={(e) => set('emergencyPhone', e.target.value)}
              />
            </div>
          </fieldset>

          <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold text-gray-700 dark:text-gray-300">
              Bank
            </legend>
            <div>
              <Label htmlFor="emp-bank">Bank</Label>
              <Input
                id="emp-bank"
                value={form.bankName}
                onChange={(e) => set('bankName', e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="emp-account">Account number</Label>
              <Input
                id="emp-account"
                value={form.bankAccountNo}
                onChange={(e) => set('bankAccountNo', e.target.value)}
              />
            </div>
          </fieldset>

          <div>
            <Label htmlFor="emp-notes">Notes</Label>
            <textarea
              id="emp-notes"
              rows={3}
              className={textareaClass}
              value={form.notes}
              onChange={(e) => set('notes', e.target.value)}
            />
          </div>
        </div>

        {error ? (
          <p role="alert" className="text-sm text-error-500">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={isSaving}
          >
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={isSaving}>
            {isSaving ? 'Saving…' : employee ? 'Save changes' : 'Add employee'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
