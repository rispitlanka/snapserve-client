'use client';

import Input from '@/components/form/input/InputField';
import Badge from '@/components/ui/badge/Badge';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { ADVANCE_SOURCE_LABELS } from '@/lib/advances';
import { formatDayLabel, formatMonthLabel } from '@/lib/attendance';
import { ROLE_DASHBOARD_ROUTE, getAuthSession } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import {
  RUN_STATUS_BADGE,
  RUN_STATUS_LABELS,
  deleteDraftRun,
  finalizePayrollRun,
  generatePayrollRun,
  getPayrollRun,
  markEpfEtfPaid,
  payPayslips,
  printPayslips,
  updateDraftPayslip,
  type PayrollRun,
  type Payslip,
} from '@/lib/payroll';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import AdjustmentsPanel from './AdjustmentsPanel';
import PaymentSourceModal from './PaymentSourceModal';

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-800">
      <dt className="text-xs text-gray-500 dark:text-gray-400">{label}</dt>
      <dd className="mt-1 text-lg font-semibold text-gray-800 tabular-nums dark:text-white/90">
        {value}
      </dd>
    </div>
  );
}

const paidDate = (iso: string) => formatDayLabel(iso.slice(0, 10));

export default function PayrollRunClient({ runId }: { runId: string }) {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [run, setRun] = useState<PayrollRun | null>(null);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Payslip | null>(null);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [payOpen, setPayOpen] = useState(false);
  const [epfOpen, setEpfOpen] = useState(false);

  const load = useCallback(async () => {
    const session = getAuthSession();
    if (!session) return;
    setLoadError('');
    try {
      setRun(await getPayrollRun(session.accessToken, runId));
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Failed to load payroll.',
      );
    }
  }, [runId]);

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

  /** Runs an action that returns the updated run. */
  const act = async (
    name: string,
    fn: (token: string) => Promise<PayrollRun>,
    success?: string,
  ) => {
    const session = getAuthSession();
    if (!session) return;
    setBusy(name);
    try {
      const next = await fn(session.accessToken);
      setRun(next);
      if (success) toast.success(success);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Something went wrong.');
      // Finalize may have refreshed the draft before refusing; show it.
      await load();
    } finally {
      setBusy('');
    }
  };

  const regenerate = () =>
    act(
      'regenerate',
      (t) => generatePayrollRun(t, run!.periodMonth),
      'Payroll worked out again from current attendance, advances and adjustments.',
    );

  const unpaid = useMemo(
    () => run?.payslips.filter((p) => !p.paidAt) ?? [],
    [run],
  );
  const selectedSlips = unpaid.filter((p) => selected.has(p.id));
  const selectedTotal = selectedSlips.reduce((s, p) => s + p.net, 0);

  if (!sessionReady) return null;

  if (loadError && !run) {
    return (
      <section className="space-y-3 rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-white/3">
        <p className="text-sm text-error-500">{loadError}</p>
        <Link href="/payroll" className="text-sm text-brand-500 underline">
          Back to payroll
        </Link>
      </section>
    );
  }
  if (!run) {
    return (
      <section className="rounded-2xl border border-gray-200 bg-white p-6 text-sm text-gray-500 dark:border-gray-800 dark:bg-white/3 dark:text-gray-400">
        Loading payroll…
      </section>
    );
  }

  const isDraft = run.status === 'DRAFT';
  const monthLabel = formatMonthLabel(run.periodMonth);
  const warnings = run.payslips.flatMap((p) =>
    p.breakdown.warnings.map((w) => `${p.employee.fullName}: ${w}`),
  );
  const totalDeductions = run.payslips.reduce(
    (s, p) => s + p.otherDeductions + p.advanceRecovery,
    0,
  );

  const handleFinalize = () => {
    if (
      !window.confirm(
        `Finalize ${monthLabel} payroll?\n\nThis locks ${monthLabel}'s attendance, advances and adjustments, and recovers advances from these payslips. It can't be undone; later corrections go into next month as adjustments.`,
      )
    ) {
      return;
    }
    void act(
      'finalize',
      (t) => finalizePayrollRun(t, run.id),
      `${monthLabel} payroll finalized.`,
    );
  };

  const handleDelete = async () => {
    if (!window.confirm(`Delete the ${monthLabel} draft?`)) return;
    const session = getAuthSession();
    if (!session) return;
    try {
      await deleteDraftRun(session.accessToken, run.id);
      toast.success('Draft deleted.');
      router.push('/payroll');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete.');
    }
  };

  const handlePrint = async (slips: Payslip[]) => {
    try {
      await printPayslips(slips, run.restaurant, run.periodMonth);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to print.');
    }
  };

  const openEdit = (p: Payslip) => {
    setEditing(p);
    setRecoveryInput(
      p.breakdown.recoveryOverride !== null
        ? String(p.breakdown.recoveryOverride)
        : '',
    );
    setNoteInput(p.note ?? '');
  };

  const saveEdit = async (useAutomatic = false) => {
    if (!editing) return;
    const amount = recoveryInput.trim() === '' ? null : Number(recoveryInput);
    if (
      !useAutomatic &&
      amount !== null &&
      (!Number.isFinite(amount) || amount < 0)
    ) {
      toast.error('Enter a recovery of zero or more, or leave it empty.');
      return;
    }
    const target = editing;
    setEditing(null);
    await act('edit', (t) =>
      updateDraftPayslip(t, run.id, target.id, {
        advanceRecovery: useAutomatic ? null : amount,
        note: noteInput.trim() || null,
      }),
    );
  };

  const toggle = (set: Set<string>, id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <Link
        href="/payroll"
        className="text-sm text-gray-500 hover:text-brand-500 dark:text-gray-400"
      >
        ← Payroll
      </Link>

      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
              {monthLabel} payroll
            </h1>
            <Badge size="sm" color={RUN_STATUS_BADGE[run.status]}>
              {RUN_STATUS_LABELS[run.status]}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {isDraft
              ? 'Check each payslip, add any bonuses or deductions, then finalize.'
              : run.finalizedAt
                ? `Finalized ${paidDate(run.finalizedAt)}. Figures are frozen.`
                : 'Figures are frozen.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isDraft ? (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void regenerate()}
                disabled={!!busy}
              >
                {busy === 'regenerate' ? 'Working…' : 'Recalculate'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleDelete()}
                disabled={!!busy}
              >
                Delete draft
              </Button>
              <Button
                size="sm"
                onClick={handleFinalize}
                disabled={!!busy || !run.canFinalize}
              >
                {busy === 'finalize' ? 'Finalizing…' : 'Finalize'}
              </Button>
            </>
          ) : (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handlePrint(run.payslips)}
              >
                Print all payslips
              </Button>
              {run.epfEtfTotal > 0 && !run.epfEtfPaidAt ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setEpfOpen(true)}
                  disabled={!!busy}
                >
                  EPF/ETF paid…
                </Button>
              ) : null}
              {unpaid.length > 0 ? (
                <Button
                  size="sm"
                  onClick={() => setPayOpen(true)}
                  disabled={!!busy || selectedSlips.length === 0}
                >
                  {selectedSlips.length
                    ? `Pay ${selectedSlips.length} selected`
                    : 'Select payslips to pay'}
                </Button>
              ) : null}
            </>
          )}
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Staff" value={String(run.payslips.length)} />
        <Stat label="Gross pay" value={formatMoney(run.totalGross)} />
        <Stat label="Net pay" value={formatMoney(run.totalNet)} />
        <Stat
          label="EPF + ETF to the funds"
          value={formatMoney(run.epfEtfTotal)}
        />
        <Stat
          label={isDraft ? 'Advances + deductions' : 'Paid'}
          value={
            isDraft
              ? formatMoney(totalDeductions)
              : `${run.paidCount} of ${run.payslips.length}`
          }
        />
      </dl>

      {isDraft && run.stale ? (
        <div className="flex flex-col gap-2 rounded-lg border border-warning-200 bg-warning-50 px-4 py-3 text-sm text-warning-700 sm:flex-row sm:items-center sm:justify-between dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-400">
          <span>
            Attendance, advances, adjustments or settings changed since this
            draft was worked out.
          </span>
          <Button size="sm" onClick={() => void regenerate()} disabled={!!busy}>
            Recalculate now
          </Button>
        </div>
      ) : null}

      {isDraft && run.blockers.length > 0 ? (
        <div className="rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          <p className="font-medium">Before you can finalize:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {run.blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
          {run.blockers.some((b) => b.includes('not marked')) ? (
            <Link
              href="/attendance/monthly"
              className="mt-2 inline-block underline"
            >
              Open monthly attendance
            </Link>
          ) : null}
        </div>
      ) : null}

      {warnings.length > 0 ? (
        <details className="rounded-lg border border-gray-200 px-4 py-3 text-sm text-gray-700 dark:border-gray-700 dark:text-gray-300">
          <summary className="cursor-pointer">
            {warnings.length} {warnings.length === 1 ? 'note' : 'notes'} to
            check
          </summary>
          <ul className="mt-2 list-disc space-y-0.5 pl-5">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </details>
      ) : null}

      {!isDraft && run.epfEtfTotal > 0 ? (
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {run.epfEtfPaidAt
            ? `EPF/ETF of Rs. ${formatMoney(run.epfEtfTotal)} recorded as paid on ${paidDate(run.epfEtfPaidAt)}.`
            : `EPF/ETF of Rs. ${formatMoney(run.epfEtfTotal)} (employee 8% + employer 12% + ETF 3%) is due by the last working day of next month.`}
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase tracking-wider text-gray-500 dark:bg-white/5 dark:text-gray-400">
            <tr>
              {!isDraft && unpaid.length > 0 ? (
                <th className="w-10 px-3 py-3">
                  <input
                    type="checkbox"
                    aria-label="Select all unpaid"
                    checked={
                      unpaid.length > 0 &&
                      unpaid.every((p) => selected.has(p.id))
                    }
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? new Set(unpaid.map((p) => p.id))
                          : new Set(),
                      )
                    }
                  />
                </th>
              ) : null}
              <th className="px-3 py-3">Employee</th>
              <th className="px-3 py-3 text-right">Days</th>
              <th className="px-3 py-3 text-right">OT h</th>
              <th className="px-3 py-3 text-right">Gross</th>
              <th className="px-3 py-3 text-right">EPF 8%</th>
              <th className="px-3 py-3 text-right">Deductions</th>
              <th className="px-3 py-3 text-right">Advance</th>
              <th className="px-3 py-3 text-right">Net pay</th>
              <th className="px-3 py-3">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {run.payslips.map((p) => {
              const open = expanded.has(p.id);
              const blocked = p.breakdown.blockers.length > 0;
              const cols = !isDraft && unpaid.length > 0 ? 10 : 9;
              return (
                <Fragment key={p.id}>
                  <tr
                    className={
                      blocked ? 'bg-error-50/50 dark:bg-error-500/5' : ''
                    }
                  >
                    {!isDraft && unpaid.length > 0 ? (
                      <td className="px-3 py-3">
                        {!p.paidAt ? (
                          <input
                            type="checkbox"
                            aria-label={`Select ${p.employee.fullName}`}
                            checked={selected.has(p.id)}
                            onChange={() => setSelected((s) => toggle(s, p.id))}
                          />
                        ) : null}
                      </td>
                    ) : null}
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setExpanded((s) => toggle(s, p.id))}
                        className="text-left"
                      >
                        <span className="font-medium text-gray-800 hover:text-brand-500 dark:text-white/90">
                          {open ? '▾' : '▸'} {p.employee.fullName}
                        </span>
                        <span className="block text-xs text-gray-500 dark:text-gray-400">
                          {p.employee.employeeCode} · {p.employee.designation}
                        </span>
                      </button>
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums text-gray-600 dark:text-gray-300">
                      {p.daysPresent}
                      {p.daysAbsent > 0 ? (
                        <span className="text-error-600 dark:text-error-400">
                          {' '}
                          / −{p.daysAbsent}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-gray-600 dark:text-gray-300">
                      {p.otHours || '—'}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-gray-800 dark:text-gray-100">
                      {formatMoney(p.gross)}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-gray-600 dark:text-gray-300">
                      {p.epfEmployee ? formatMoney(p.epfEmployee) : '—'}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-gray-600 dark:text-gray-300">
                      {p.otherDeductions ? formatMoney(p.otherDeductions) : '—'}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums text-gray-600 dark:text-gray-300">
                      {p.advanceRecovery ? formatMoney(p.advanceRecovery) : '—'}
                      {p.breakdown.recoveryOverride !== null ? (
                        <span className="block text-[11px] text-brand-500">
                          set by you
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums text-gray-800 dark:text-white/90">
                      {formatMoney(p.net)}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      {isDraft ? (
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          disabled={!!busy}
                          className="text-xs text-brand-500 hover:underline disabled:opacity-50"
                        >
                          Edit
                        </button>
                      ) : (
                        <span className="flex items-center justify-end gap-3">
                          {p.paidAt ? (
                            <Badge size="sm" color="success">
                              Paid
                            </Badge>
                          ) : (
                            <Badge size="sm" color="light">
                              Unpaid
                            </Badge>
                          )}
                          <button
                            type="button"
                            onClick={() => void handlePrint([p])}
                            className="text-xs text-brand-500 hover:underline"
                          >
                            Print
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                  {open ? (
                    <tr className="bg-gray-50/60 dark:bg-white/3">
                      <td colSpan={cols} className="px-6 py-3">
                        <ul className="max-w-xl space-y-1 text-xs">
                          {p.breakdown.lines.map((l) => (
                            <li
                              key={l.key}
                              className={`flex justify-between gap-4 ${l.kind === 'info' ? 'text-gray-500 dark:text-gray-400' : 'text-gray-700 dark:text-gray-300'}`}
                            >
                              <span>{l.label}</span>
                              <span className="tabular-nums">
                                {formatMoney(l.amount)}
                              </span>
                            </li>
                          ))}
                        </ul>
                        {[...p.breakdown.blockers, ...p.breakdown.warnings].map(
                          (w) => (
                            <p
                              key={w}
                              className="mt-2 text-xs text-warning-700 dark:text-warning-400"
                            >
                              {w}
                            </p>
                          ),
                        )}
                        {p.note ? (
                          <p className="mt-2 text-xs text-gray-600 dark:text-gray-400">
                            Note: {p.note}
                          </p>
                        ) : null}
                        {p.paidAt ? (
                          <p className="mt-2 text-xs text-gray-600 dark:text-gray-400">
                            Paid {paidDate(p.paidAt)}
                            {p.paidSource
                              ? ` · ${ADVANCE_SOURCE_LABELS[p.paidSource]}`
                              : ''}
                          </p>
                        ) : null}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <AdjustmentsPanel
        month={run.periodMonth}
        employees={run.payslips.map((p) => p.employee)}
        editable={isDraft}
        onChanged={regenerate}
      />

      {editing ? (
        <Modal
          isOpen
          onClose={() => setEditing(null)}
          className="max-w-md p-4 sm:p-6"
        >
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              {editing.employee.fullName}
            </h2>
            <label className="block text-sm text-gray-700 dark:text-gray-400">
              Advance recovery this month (Rs.)
              <Input
                type="number"
                inputMode="decimal"
                min="0"
                step={0.01}
                value={recoveryInput}
                onChange={(e) => setRecoveryInput(e.target.value)}
                className="mt-1"
                hint={`Automatic: Rs. ${formatMoney(editing.breakdown.advanceDue)} due from the recovery plans. Leave empty to use it. Never more than net pay allows.`}
              />
            </label>
            <label className="block text-sm text-gray-700 dark:text-gray-400">
              Note on payslip
              <Input
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                className="mt-1"
              />
            </label>
            <div className="flex flex-wrap justify-between gap-2">
              {editing.breakdown.recoveryOverride !== null ? (
                <button
                  type="button"
                  onClick={() => void saveEdit(true)}
                  className="text-sm text-brand-500 hover:underline"
                >
                  Use automatic amount
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setEditing(null)}
                >
                  Cancel
                </Button>
                <Button size="sm" onClick={() => void saveEdit()}>
                  Save
                </Button>
              </div>
            </div>
          </div>
        </Modal>
      ) : null}

      {payOpen ? (
        <PaymentSourceModal
          title={`Pay ${selectedSlips.length} ${selectedSlips.length === 1 ? 'salary' : 'salaries'}`}
          amount={selectedTotal}
          description={
            <>
              Saves one “Salaries” expense per person for their net pay. Don’t
              also enter salaries on the Expenses page.
            </>
          }
          confirmLabel="Mark paid"
          onClose={() => setPayOpen(false)}
          onConfirm={async (source, registerId) => {
            const session = getAuthSession();
            if (!session) return;
            const next = await payPayslips(session.accessToken, run.id, {
              payslipIds: selectedSlips.map((p) => p.id),
              source,
              registerId,
            });
            setRun(next);
            setSelected(new Set());
            setPayOpen(false);
            toast.success('Payment recorded.');
          }}
        />
      ) : null}

      {epfOpen ? (
        <PaymentSourceModal
          title={`EPF & ETF for ${monthLabel}`}
          amount={run.epfEtfTotal}
          description={
            <>
              Employee EPF {formatMoney(run.totalEmployeeEpf)} + employer EPF{' '}
              {formatMoney(run.totalEmployerEpf)} + ETF{' '}
              {formatMoney(run.totalEtf)}. Saved as one “EPF &amp; ETF” expense.
            </>
          }
          confirmLabel="Record payment"
          onClose={() => setEpfOpen(false)}
          onConfirm={async (source, registerId) => {
            const session = getAuthSession();
            if (!session) return;
            setRun(
              await markEpfEtfPaid(session.accessToken, run.id, {
                source,
                registerId,
              }),
            );
            setEpfOpen(false);
            toast.success('EPF/ETF payment recorded.');
          }}
        />
      ) : null}
    </section>
  );
}
