'use client';

import {
  AdminTableFrame,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from '@/components/admin/AdminTable';
import Input from '@/components/form/input/InputField';
import Badge from '@/components/ui/badge/Badge';
import Button from '@/components/ui/button/Button';
import { formatMonthLabel, shiftMonth, todayLocal } from '@/lib/attendance';
import { ROLE_DASHBOARD_ROUTE, getAuthSession } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import {
  RUN_STATUS_BADGE,
  RUN_STATUS_LABELS,
  generatePayrollRun,
  listPayrollRuns,
  type PayrollRunSummary,
} from '@/lib/payroll';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';

/** Early in a month you're usually paying last month; later, this month. */
const defaultMonth = () => {
  const today = todayLocal();
  const month = today.slice(0, 7);
  return Number(today.slice(8)) <= 15 ? shiftMonth(month, -1) : month;
};

export default function PayrollRunsClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [runs, setRuns] = useState<PayrollRunSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [month, setMonth] = useState(defaultMonth);
  const [isGenerating, setIsGenerating] = useState(false);

  const load = useCallback(async () => {
    const session = getAuthSession();
    if (!session) return;
    setIsLoading(true);
    setLoadError('');
    try {
      setRuns(await listPayrollRuns(session.accessToken));
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Failed to load payroll.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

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

  const existing = runs.find((r) => r.periodMonth === month);
  const currentMonth = todayLocal().slice(0, 7);

  const handleRun = async () => {
    if (existing) {
      router.push(`/payroll/${existing.id}`);
      return;
    }
    const session = getAuthSession();
    if (!session) return;
    setIsGenerating(true);
    try {
      const run = await generatePayrollRun(session.accessToken, month);
      toast.success(`Draft payroll for ${formatMonthLabel(month)} is ready.`);
      router.push(`/payroll/${run.id}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to run payroll.',
      );
    } finally {
      setIsGenerating(false);
    }
  };

  if (!sessionReady) return null;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div>
        <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
          Payroll
        </h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Each month goes Draft → Finalized → Paid. Finalizing locks that
          month’s attendance, advances and adjustments.{' '}
          <Link
            href="/settings/payroll"
            className="text-brand-500 hover:underline"
          >
            Payroll settings
          </Link>
        </p>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 p-4 sm:flex-row sm:items-end dark:border-gray-800">
        <label className="text-sm text-gray-700 dark:text-gray-400">
          Month
          <Input
            type="month"
            value={month}
            max={currentMonth}
            onChange={(e) => e.target.value && setMonth(e.target.value)}
            className="mt-1 h-10!"
          />
        </label>
        <Button
          size="sm"
          onClick={() => void handleRun()}
          disabled={isGenerating || !month || month > currentMonth}
        >
          {isGenerating
            ? 'Working it out…'
            : existing
              ? `Open ${formatMonthLabel(month)} payroll`
              : `Run payroll for ${formatMonthLabel(month)}`}
        </Button>
      </div>

      <AdminTableFrame>
        <Table className="divide-y divide-gray-200 dark:divide-gray-700">
          <TableHeader>
            <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
              <TableCell isHeader className="px-3 py-3">
                Month
              </TableCell>
              <TableCell isHeader className="px-3 py-3">
                Status
              </TableCell>
              <TableCell isHeader className="px-3 py-3 text-right">
                Staff
              </TableCell>
              <TableCell isHeader className="px-3 py-3 text-right">
                Gross
              </TableCell>
              <TableCell isHeader className="px-3 py-3 text-right">
                Net pay
              </TableCell>
              <TableCell isHeader className="px-3 py-3">
                Paid
              </TableCell>
              <TableCell isHeader className="px-3 py-3">
                EPF / ETF
              </TableCell>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
            {isLoading ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                >
                  Loading…
                </TableCell>
              </TableRow>
            ) : loadError ? (
              <TableRow>
                <TableCell colSpan={7} className="px-3 py-8 text-sm">
                  <span className="text-error-500">{loadError}</span>{' '}
                  <button
                    type="button"
                    className="text-brand-500 underline"
                    onClick={() => void load()}
                  >
                    Try again
                  </button>
                </TableCell>
              </TableRow>
            ) : runs.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                >
                  No payroll yet. Choose a month above to work out the first
                  one.
                </TableCell>
              </TableRow>
            ) : (
              runs.map((r) => (
                <TableRow
                  key={r.id}
                  className="hover:bg-gray-50 dark:hover:bg-white/5"
                >
                  <TableCell className="px-3 py-3 text-sm">
                    <Link
                      href={`/payroll/${r.id}`}
                      className="font-medium text-gray-800 hover:text-brand-500 dark:text-white/90"
                    >
                      {formatMonthLabel(r.periodMonth)}
                    </Link>
                  </TableCell>
                  <TableCell className="px-3 py-3 text-sm">
                    <Badge size="sm" color={RUN_STATUS_BADGE[r.status]}>
                      {RUN_STATUS_LABELS[r.status]}
                    </Badge>
                  </TableCell>
                  <TableCell className="px-3 py-3 text-right text-sm tabular-nums text-gray-600 dark:text-gray-300">
                    {r.employeeCount}
                  </TableCell>
                  <TableCell className="px-3 py-3 text-right text-sm tabular-nums text-gray-600 dark:text-gray-300">
                    {formatMoney(r.totalGross)}
                  </TableCell>
                  <TableCell className="px-3 py-3 text-right text-sm font-medium tabular-nums text-gray-800 dark:text-white/90">
                    {formatMoney(r.totalNet)}
                  </TableCell>
                  <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                    {r.status === 'DRAFT'
                      ? '—'
                      : `${r.paidCount} of ${r.employeeCount}`}
                  </TableCell>
                  <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                    {r.status === 'DRAFT'
                      ? '—'
                      : r.totalEmployerEpf + r.totalEtf === 0
                        ? 'None due'
                        : r.epfEtfPaidAt
                          ? 'Paid'
                          : 'Not paid'}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </AdminTableFrame>
    </section>
  );
}
