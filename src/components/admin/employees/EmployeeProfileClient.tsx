'use client';

import Label from '@/components/form/Label';
import Input from '@/components/form/input/InputField';
import Badge from '@/components/ui/badge/Badge';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { ROLE_DASHBOARD_ROUTE, getAuthSession } from '@/lib/auth';
import {
  EMPLOYEE_STATUS_BADGE_COLOR,
  EMPLOYEE_STATUS_LABELS,
  EMPLOYMENT_TYPE_LABELS,
  PAY_TYPE_LABELS,
  formatPayRate,
  getEmployeeSummary,
  listDesignations,
  reinstateEmployee,
  resignEmployee,
  type EmployeeSummary,
} from '@/lib/employees';
import { formatMonthLabel } from '@/lib/attendance';
import { formatMoney } from '@/lib/format';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import AdvanceFormModal from '../advances/AdvanceFormModal';
import EmployeeAdvancesPanel from '../advances/EmployeeAdvancesPanel';
import EmployeeAttendanceCalendar from '../attendance/EmployeeAttendanceCalendar';
import EmployeeFormModal from './EmployeeFormModal';

const formatDay = (value: string | null) => {
  if (!value) return '—';
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

const todayLocal = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
        {label}
      </dt>
      <dd className="mt-1 text-sm break-words text-gray-800 dark:text-white/90">
        {value || '—'}
      </dd>
    </div>
  );
}

function DetailSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
      <h3 className="mb-4 text-sm font-semibold text-gray-700 dark:text-gray-300">
        {title}
      </h3>
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {children}
      </dl>
    </section>
  );
}

type Tab = 'details' | 'attendance' | 'advances' | 'payslips';
const TABS: { id: Tab; label: string }[] = [
  { id: 'details', label: 'Details' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'advances', label: 'Advances' },
  { id: 'payslips', label: 'Payslips' },
];

export default function EmployeeProfileClient({
  employeeId,
}: {
  employeeId: string;
}) {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [summary, setSummary] = useState<EmployeeSummary | null>(null);
  const [designations, setDesignations] = useState<string[]>([]);
  const [loadError, setLoadError] = useState('');
  const [activeTab, setActiveTab] = useState<Tab>('details');
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isResignOpen, setIsResignOpen] = useState(false);
  const [resignForm, setResignForm] = useState({
    leaveDate: todayLocal(),
    status: 'RESIGNED' as 'RESIGNED' | 'TERMINATED',
    reason: '',
  });
  const [isWorking, setIsWorking] = useState(false);
  const [isAdvanceOpen, setIsAdvanceOpen] = useState(false);
  // Bumped after an advance is given from the header so the tab reloads.
  const [advancesVersion, setAdvancesVersion] = useState(0);

  const load = useCallback(async () => {
    const session = getAuthSession();
    if (!session) return;
    setLoadError('');
    try {
      const [data, desig] = await Promise.all([
        getEmployeeSummary(session.accessToken, employeeId),
        listDesignations(session.accessToken),
      ]);
      setSummary(data);
      setDesignations(desig);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Failed to load employee.',
      );
    }
  }, [employeeId]);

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
      setSessionReady(true);
      await load();
    };
    void init();
  }, [router, load]);

  const handleResign = async (event: React.FormEvent) => {
    event.preventDefault();
    const session = getAuthSession();
    if (!session || !summary) return;
    if (resignForm.leaveDate < summary.employee.joinDate) {
      toast.error('Leaving date cannot be before the join date.');
      return;
    }
    setIsWorking(true);
    try {
      const result = await resignEmployee(session.accessToken, employeeId, {
        leaveDate: resignForm.leaveDate,
        status: resignForm.status,
        reason: resignForm.reason.trim() || undefined,
      });
      setIsResignOpen(false);
      toast.success(
        `${result.employee.fullName} marked ${EMPLOYEE_STATUS_LABELS[result.employee.status].toLowerCase()}.`,
      );
      if (result.outstandingAdvance > 0) {
        toast(
          `Outstanding advance: Rs. ${formatMoney(result.outstandingAdvance)}. It will be recovered from the final payslip where possible.`,
          { icon: '⚠️', duration: 8000 },
        );
      }
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save.');
    } finally {
      setIsWorking(false);
    }
  };

  const handleReinstate = async () => {
    const session = getAuthSession();
    if (!session || !summary) return;
    if (
      !window.confirm(
        `Make ${summary.employee.fullName} active again? Their leaving date will be cleared.`,
      )
    ) {
      return;
    }
    setIsWorking(true);
    try {
      await reinstateEmployee(session.accessToken, employeeId);
      toast.success('Employee is active again.');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save.');
    } finally {
      setIsWorking(false);
    }
  };

  if (!sessionReady) return null;

  if (loadError) {
    return (
      <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-white/3">
        <p className="text-sm text-error-500">{loadError}</p>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => void load()}>
            Try again
          </Button>
          <Link
            href="/manage-employees"
            className="text-sm text-brand-500 underline self-center"
          >
            Back to employees
          </Link>
        </div>
      </section>
    );
  }

  if (!summary) {
    return (
      <section className="rounded-2xl border border-gray-200 bg-white p-6 text-sm text-gray-500 dark:border-gray-800 dark:bg-white/3 dark:text-gray-400">
        Loading employee…
      </section>
    );
  }

  const { employee, warnings, advanceBalance } = summary;
  const isActive = employee.status === 'ACTIVE';

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <Link
        href="/manage-employees"
        className="text-sm text-gray-500 hover:text-brand-500 dark:text-gray-400"
      >
        ← Employees
      </Link>

      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
              {employee.fullName}
            </h1>
            <Badge
              size="sm"
              color={EMPLOYEE_STATUS_BADGE_COLOR[employee.status]}
            >
              {EMPLOYEE_STATUS_LABELS[employee.status]}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {employee.employeeCode} · {employee.designation} ·{' '}
            {formatPayRate(employee.basicRate, employee.payType)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setIsEditOpen(true)}
            disabled={isWorking}
          >
            Edit
          </Button>
          <Link
            href={`/reports/employee-statement?employeeId=${employee.id}`}
            className="inline-flex items-center rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
          >
            View statement
          </Link>
          {isActive ? (
            <Button
              size="sm"
              onClick={() => setIsAdvanceOpen(true)}
              disabled={isWorking}
            >
              Give advance
            </Button>
          ) : null}
          {isActive ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setResignForm({
                  leaveDate: todayLocal(),
                  status: 'RESIGNED',
                  reason: '',
                });
                setIsResignOpen(true);
              }}
              disabled={isWorking}
            >
              Resign / terminate
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleReinstate()}
              disabled={isWorking}
            >
              Reinstate
            </Button>
          )}
        </div>
      </header>

      {warnings.length > 0 ? (
        <ul className="space-y-1 rounded-lg border border-warning-200 bg-warning-50 px-4 py-3 text-sm text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-400">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      ) : null}

      {advanceBalance > 0 ? (
        <p className="text-sm text-gray-700 dark:text-gray-300">
          Outstanding advance:{' '}
          <span className="font-semibold tabular-nums">
            Rs. {formatMoney(advanceBalance)}
          </span>
        </p>
      ) : null}

      <div
        role="tablist"
        aria-label="Employee sections"
        className="flex gap-1 border-b border-gray-200 dark:border-gray-800"
      >
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
              activeTab === tab.id
                ? 'border-brand-500 text-brand-500'
                : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'details' ? (
        <div role="tabpanel" className="space-y-4">
          <DetailSection title="Job">
            <Field label="Designation" value={employee.designation} />
            <Field
              label="Employment type"
              value={EMPLOYMENT_TYPE_LABELS[employee.employmentType]}
            />
            <Field label="Join date" value={formatDay(employee.joinDate)} />
            {employee.leaveDate ? (
              <Field
                label="Leaving date"
                value={formatDay(employee.leaveDate)}
              />
            ) : null}
          </DetailSection>
          <DetailSection title="Pay">
            <Field label="Pay type" value={PAY_TYPE_LABELS[employee.payType]} />
            <Field
              label="Rate"
              value={formatPayRate(employee.basicRate, employee.payType)}
            />
            <Field
              label="EPF / ETF"
              value={
                employee.epfEnabled
                  ? `Yes${employee.epfNumber ? ` · ${employee.epfNumber}` : ''}`
                  : 'Not registered'
              }
            />
          </DetailSection>
          <DetailSection title="Personal">
            <Field label="NIC" value={employee.nic} />
            <Field
              label="Phone"
              value={
                employee.phone ? (
                  <a href={`tel:${employee.phone}`} className="text-brand-500">
                    {employee.phone}
                  </a>
                ) : null
              }
            />
            <Field label="Address" value={employee.address} />
            <Field
              label="Emergency contact"
              value={[employee.emergencyName, employee.emergencyPhone]
                .filter(Boolean)
                .join(' · ')}
            />
          </DetailSection>
          <DetailSection title="Bank">
            <Field label="Bank" value={employee.bankName} />
            <Field label="Account number" value={employee.bankAccountNo} />
          </DetailSection>
          {employee.notes ? (
            <section className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
              <h3 className="mb-2 text-sm font-semibold text-gray-700 dark:text-gray-300">
                Notes
              </h3>
              <p className="text-sm whitespace-pre-line text-gray-800 dark:text-white/90">
                {employee.notes}
              </p>
            </section>
          ) : null}
        </div>
      ) : null}

      {activeTab === 'attendance' ? (
        <div role="tabpanel">
          <EmployeeAttendanceCalendar employeeId={employee.id} />
        </div>
      ) : null}

      {activeTab === 'advances' ? (
        <div role="tabpanel">
          <EmployeeAdvancesPanel
            key={advancesVersion}
            employee={{ id: employee.id, fullName: employee.fullName }}
            canGiveAdvance={isActive}
            onChanged={() => void load()}
          />
        </div>
      ) : null}

      {activeTab === 'payslips' ? (
        <div role="tabpanel" className="space-y-3">
          {summary.payslips.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              No payslips yet. They appear here once a payroll run includes{' '}
              {employee.fullName}.
            </p>
          ) : (
            <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 text-sm dark:divide-gray-800 dark:border-gray-800">
              {summary.payslips.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                >
                  <Link
                    href={`/payroll/${p.payrollRunId}`}
                    className="font-medium text-gray-800 hover:text-brand-500 dark:text-white/90"
                  >
                    {formatMonthLabel(p.periodMonth)}
                  </Link>
                  <span className="text-gray-600 tabular-nums dark:text-gray-300">
                    Gross {formatMoney(p.gross)} · Net{' '}
                    <span className="font-semibold text-gray-800 dark:text-white/90">
                      {formatMoney(p.net)}
                    </span>
                  </span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {p.paidAt
                      ? `Paid ${formatDay(p.paidAt.slice(0, 10))}`
                      : 'Not paid'}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Open a month to print its payslip. Shows the latest six.
          </p>
        </div>
      ) : null}

      {isAdvanceOpen ? (
        <AdvanceFormModal
          employee={{ id: employee.id, fullName: employee.fullName }}
          onClose={() => setIsAdvanceOpen(false)}
          onSaved={() => {
            setIsAdvanceOpen(false);
            setAdvancesVersion((v) => v + 1);
            setActiveTab('advances');
            void load();
          }}
        />
      ) : null}

      {isEditOpen ? (
        <EmployeeFormModal
          isOpen
          employee={employee}
          designations={designations}
          onClose={() => setIsEditOpen(false)}
          onSaved={() => {
            setIsEditOpen(false);
            void load();
          }}
        />
      ) : null}

      <Modal
        isOpen={isResignOpen}
        onClose={() => setIsResignOpen(false)}
        className="max-w-md p-4 sm:p-6"
      >
        <form onSubmit={(e) => void handleResign(e)} className="space-y-4">
          <div>
            <h2 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              {employee.fullName} is leaving
            </h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              They stop appearing on the daily attendance sheet after their last
              day. Their records and payslips are kept.
            </p>
          </div>
          <div>
            <Label htmlFor="resign-date" required>
              Last working day
            </Label>
            <Input
              id="resign-date"
              type="date"
              min={employee.joinDate}
              value={resignForm.leaveDate}
              onChange={(e) =>
                setResignForm((f) => ({ ...f, leaveDate: e.target.value }))
              }
            />
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-400">
              Reason for leaving
            </legend>
            <div className="flex gap-4">
              {(['RESIGNED', 'TERMINATED'] as const).map((value) => (
                <label
                  key={value}
                  className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"
                >
                  <input
                    type="radio"
                    name="resign-status"
                    value={value}
                    checked={resignForm.status === value}
                    onChange={() =>
                      setResignForm((f) => ({ ...f, status: value }))
                    }
                  />
                  {EMPLOYEE_STATUS_LABELS[value]}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <Label htmlFor="resign-reason">Note (optional)</Label>
            <Input
              id="resign-reason"
              value={resignForm.reason}
              onChange={(e) =>
                setResignForm((f) => ({ ...f, reason: e.target.value }))
              }
              placeholder="Added to the employee’s notes"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setIsResignOpen(false)}
              disabled={isWorking}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={isWorking}>
              {isWorking ? 'Saving…' : 'Confirm'}
            </Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
