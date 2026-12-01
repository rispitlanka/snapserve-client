'use client';

import Label from '@/components/form/Label';
import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { ROLE_DASHBOARD_ROUTE, getAuthSession } from '@/lib/auth';
import {
  getPayrollSettings,
  updatePayrollSettings,
  type PayrollSettings,
} from '@/lib/payroll';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';

type Form = Record<keyof PayrollSettings, string | boolean>;

const NUMBER_FIELDS: {
  key: Exclude<keyof PayrollSettings, 'otEpfLiable'>;
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
}[] = [
  {
    key: 'workingDaysPerMonth',
    label: 'Working days per month',
    hint: 'Monthly salary ÷ this = daily rate for no-pay days. Usually 26 or 30.',
    min: 1,
    max: 31,
    step: 1,
  },
  {
    key: 'hoursPerDay',
    label: 'Hours per day',
    hint: 'Daily rate ÷ this = hourly rate for overtime.',
    min: 1,
    max: 24,
    step: 0.5,
  },
  {
    key: 'otMultiplier',
    label: 'Overtime rate (× hourly)',
    hint: '1.5 means time and a half.',
    min: 1,
    max: 5,
    step: 0.25,
  },
  {
    key: 'epfEmployeeRate',
    label: 'EPF employee (%)',
    hint: 'Deducted from the employee’s pay. Statutory rate is 8%.',
    min: 0,
    max: 100,
    step: 0.5,
  },
  {
    key: 'epfEmployerRate',
    label: 'EPF employer (%)',
    hint: 'Paid by the restaurant. Statutory rate is 12%.',
    min: 0,
    max: 100,
    step: 0.5,
  },
  {
    key: 'etfRate',
    label: 'ETF (%)',
    hint: 'Paid by the restaurant. Statutory rate is 3%.',
    min: 0,
    max: 100,
    step: 0.5,
  },
];

export default function PayrollSettingsClient() {
  const router = useRouter();
  const [form, setForm] = useState<Form | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const init = async () => {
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
        const s = await getPayrollSettings(session.accessToken);
        setForm({
          workingDaysPerMonth: String(s.workingDaysPerMonth),
          hoursPerDay: String(s.hoursPerDay),
          otMultiplier: String(s.otMultiplier),
          otEpfLiable: s.otEpfLiable,
          epfEmployeeRate: String(s.epfEmployeeRate),
          epfEmployerRate: String(s.epfEmployerRate),
          etfRate: String(s.etfRate),
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load.');
      }
    };
    void init();
  }, [router]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form) return;
    setError('');
    const body: Partial<PayrollSettings> = {
      otEpfLiable: Boolean(form.otEpfLiable),
    };
    for (const f of NUMBER_FIELDS) {
      const value = Number(form[f.key]);
      if (!Number.isFinite(value) || value < f.min || value > f.max) {
        setError(`${f.label} must be between ${f.min} and ${f.max}.`);
        return;
      }
      if (f.key === 'workingDaysPerMonth' && !Number.isInteger(value)) {
        setError('Working days per month must be a whole number.');
        return;
      }
      body[f.key] = value;
    }
    const session = getAuthSession();
    if (!session) return;
    setIsSaving(true);
    try {
      await updatePayrollSettings(session.accessToken, body);
      toast.success(
        'Payroll settings saved. Recalculate any draft payroll to use them.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="max-w-3xl space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div>
        <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
          Payroll settings
        </h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Used when payroll is worked out. Finalized months keep the figures
          they were finalized with. Check the EPF/ETF choices with your
          accountant.{' '}
          <Link href="/payroll" className="text-brand-500 hover:underline">
            Back to payroll
          </Link>
        </p>
      </div>

      {!form ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {error || 'Loading…'}
        </p>
      ) : (
        <form onSubmit={(e) => void save(e)} className="space-y-5">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {NUMBER_FIELDS.map((f) => (
              <div key={f.key}>
                <Label htmlFor={`ps-${f.key}`}>{f.label}</Label>
                <Input
                  id={`ps-${f.key}`}
                  type="number"
                  inputMode="decimal"
                  min={String(f.min)}
                  max={String(f.max)}
                  step={f.step}
                  value={String(form[f.key])}
                  onChange={(e) =>
                    setForm(
                      (prev) => prev && { ...prev, [f.key]: e.target.value },
                    )
                  }
                  hint={f.hint}
                />
              </div>
            ))}
          </div>
          <label className="flex items-start gap-3 text-sm text-gray-700 dark:text-gray-300">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={Boolean(form.otEpfLiable)}
              onChange={(e) =>
                setForm(
                  (prev) => prev && { ...prev, otEpfLiable: e.target.checked },
                )
              }
            />
            <span>
              Overtime counts for EPF/ETF
              <span className="block text-xs text-gray-500 dark:text-gray-400">
                Off by default. Turn on only if your accountant says overtime is
                part of EPF earnings.
              </span>
            </span>
          </label>

          {error ? (
            <p role="alert" className="text-sm text-error-500">
              {error}
            </p>
          ) : null}

          <Button type="submit" size="sm" disabled={isSaving}>
            {isSaving ? 'Saving…' : 'Save settings'}
          </Button>
        </form>
      )}
    </section>
  );
}
