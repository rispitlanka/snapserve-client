'use client';

import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import {
  formatDayLabel,
  formatMonthLabel,
  shiftMonth,
  todayLocal,
} from '@/lib/attendance';
import { ROLE_DASHBOARD_ROUTE, getAuthSession } from '@/lib/auth';
import { EMPLOYEE_STATUS_LABELS } from '@/lib/employees';
import { downloadCsv } from '@/lib/export/csv';
import { buildReportPrintHtml } from '@/lib/export/reportPrint';
import { formatMoney } from '@/lib/format';
import {
  fetchAdvancesOutstanding,
  fetchEpfEtfReport,
  fetchPayrollSummary,
} from '@/lib/payroll/reports';
import { openPrintWindow } from '@/lib/print/openPrintWindow';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';

type Tab = 'summary' | 'advances' | 'epf';
const TABS: { id: Tab; label: string }[] = [
  { id: 'summary', label: 'Payroll summary' },
  { id: 'advances', label: 'Outstanding advances' },
  { id: 'epf', label: 'EPF / ETF' },
];

/** A report as plain rows, so screen, print and CSV all use the same data. */
type Table = {
  title: string;
  subtitle: string;
  columns: { header: string; align?: 'left' | 'right' }[];
  rows: string[][];
  totals?: string[];
  links?: (string | null)[];
  note?: string;
  empty: string;
};

export default function PayrollReportsClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [tab, setTab] = useState<Tab>('summary');
  const thisMonth = todayLocal().slice(0, 7);
  const [from, setFrom] = useState(`${thisMonth.slice(0, 4)}-01`);
  const [to, setTo] = useState(thisMonth);
  const [epfMonth, setEpfMonth] = useState(shiftMonth(thisMonth, -1));
  const [table, setTable] = useState<Table | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    async (which: Tab, params: { from: string; to: string; month: string }) => {
      const session = getAuthSession();
      if (!session) return;
      setIsLoading(true);
      setError('');
      try {
        if (which === 'summary') {
          const r = await fetchPayrollSummary(
            session.accessToken,
            params.from,
            params.to,
          );
          setTable({
            title: 'Payroll summary',
            subtitle: `${formatMonthLabel(params.from)} – ${formatMonthLabel(params.to)} · finalized payroll only`,
            columns: [
              { header: 'Month' },
              { header: 'Staff', align: 'right' },
              { header: 'Gross', align: 'right' },
              { header: 'EPF 8%', align: 'right' },
              { header: 'Deductions', align: 'right' },
              { header: 'Advances', align: 'right' },
              { header: 'Net', align: 'right' },
              { header: 'Employer EPF', align: 'right' },
              { header: 'ETF', align: 'right' },
              { header: 'Cost', align: 'right' },
            ],
            rows: r.rows.map((x) => [
              formatMonthLabel(x.periodMonth),
              String(x.staff),
              formatMoney(x.gross),
              formatMoney(x.epfEmployee),
              formatMoney(x.otherDeductions),
              formatMoney(x.advanceRecovery),
              formatMoney(x.net),
              formatMoney(x.employerEpf),
              formatMoney(x.etf),
              formatMoney(x.cost),
            ]),
            links: r.rows.map((x) => `/payroll/${x.id}`),
            totals: [
              'Total',
              '',
              formatMoney(r.totals.gross),
              formatMoney(r.totals.epfEmployee),
              formatMoney(r.totals.otherDeductions),
              formatMoney(r.totals.advanceRecovery),
              formatMoney(r.totals.net),
              formatMoney(r.totals.employerEpf),
              formatMoney(r.totals.etf),
              formatMoney(r.totals.cost),
            ],
            note: 'Cost = gross + employer EPF + ETF. In the P&L this shows up as advances, net salaries and the EPF/ETF payment, so the months can differ when an advance is given in one month and recovered in the next.',
            empty: 'No finalized payroll in these months.',
          });
        } else if (which === 'advances') {
          const r = await fetchAdvancesOutstanding(session.accessToken);
          setTable({
            title: 'Outstanding advances',
            subtitle: `As of ${formatDayLabel(todayLocal())}`,
            columns: [
              { header: 'Employee' },
              { header: 'Status' },
              { header: 'Advances', align: 'right' },
              { header: 'Oldest' },
              { header: 'Given', align: 'right' },
              { header: 'Recovered', align: 'right' },
              { header: 'Balance', align: 'right' },
            ],
            rows: r.rows.map((x) => [
              `${x.employee.fullName} (${x.employee.employeeCode})`,
              EMPLOYEE_STATUS_LABELS[x.employee.status],
              String(x.count),
              x.oldest,
              formatMoney(x.amount),
              formatMoney(x.recovered),
              formatMoney(x.balance),
            ]),
            links: r.rows.map((x) => `/manage-employees/${x.employee.id}`),
            totals: [
              'Total',
              '',
              '',
              '',
              formatMoney(r.totals.amount),
              formatMoney(r.totals.recovered),
              formatMoney(r.totals.balance),
            ],
            empty: 'No one owes an advance.',
          });
        } else {
          const r = await fetchEpfEtfReport(session.accessToken, params.month);
          setTable({
            title: 'EPF / ETF contributions',
            subtitle: `${formatMonthLabel(params.month)}${r.paidAt ? ` · paid ${formatDayLabel(r.paidAt.slice(0, 10))}` : r.finalized ? ' · not paid yet' : ''}`,
            columns: [
              { header: 'EPF no.' },
              { header: 'Name' },
              { header: 'NIC' },
              { header: 'Earnings', align: 'right' },
              { header: 'Employee 8%', align: 'right' },
              { header: 'Employer 12%', align: 'right' },
              { header: 'EPF total', align: 'right' },
              { header: 'ETF 3%', align: 'right' },
            ],
            rows: r.rows.map((x) => [
              x.epfNumber ?? '—',
              `${x.fullName} (${x.employeeCode})`,
              x.nic ?? '—',
              formatMoney(x.earnings),
              formatMoney(x.epfEmployee),
              formatMoney(x.epfEmployer),
              formatMoney(x.epfTotal),
              formatMoney(x.etf),
            ]),
            totals: r.totals
              ? [
                  'Total',
                  '',
                  '',
                  formatMoney(r.totals.earnings),
                  formatMoney(r.totals.epfEmployee),
                  formatMoney(r.totals.epfEmployer),
                  formatMoney(r.totals.epfTotal),
                  formatMoney(r.totals.etf),
                ]
              : undefined,
            note: r.totals
              ? `Pay to the funds: Rs. ${formatMoney(r.totals.grandTotal)} (EPF ${formatMoney(r.totals.epfTotal)} + ETF ${formatMoney(r.totals.etf)}), due by the last working day of next month.`
              : undefined,
            empty: r.finalized
              ? 'No one had EPF/ETF this month.'
              : `Payroll for ${formatMonthLabel(params.month)} isn’t finalized yet.`,
          });
        }
      } catch (err) {
        setTable(null);
        setError(err instanceof Error ? err.message : 'Failed to load.');
      } finally {
        setIsLoading(false);
      }
    },
    [],
  );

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
      const m = todayLocal().slice(0, 7);
      await load('summary', {
        from: `${m.slice(0, 4)}-01`,
        to: m,
        month: shiftMonth(m, -1),
      });
    };
    void init();
  }, [router, load]);

  const params = { from, to, month: epfMonth };

  const switchTab = (next: Tab) => {
    setTab(next);
    setTable(null);
    void load(next, params);
  };

  const handlePrint = () => {
    if (!table) return;
    openPrintWindow(
      buildReportPrintHtml({
        title: table.title,
        subtitle: table.subtitle,
        columns: table.columns,
        rows: table.totals ? [...table.rows, table.totals] : table.rows,
        footerNote: table.note,
      }),
      table.title,
    );
  };

  const handleCsv = () => {
    if (!table) return;
    downloadCsv(
      `${table.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${todayLocal()}`,
      table.columns.map((c) => c.header),
      table.totals ? [...table.rows, table.totals] : table.rows,
    );
    toast.success('Exported. Open the file in Excel.');
  };

  if (!sessionReady) return null;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div>
        <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
          Payroll reports
        </h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          For one person’s history, use the{' '}
          <Link
            href="/reports/employee-statement"
            className="text-brand-500 hover:underline"
          >
            employee statement
          </Link>
          .
        </p>
      </div>

      <div
        role="tablist"
        className="flex gap-1 overflow-x-auto border-b border-gray-200 dark:border-gray-800"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => switchTab(t.id)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium whitespace-nowrap ${
              tab === t.id
                ? 'border-brand-500 text-brand-500'
                : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-wrap items-end gap-3">
          {tab === 'summary' ? (
            <>
              <label className="text-sm text-gray-700 dark:text-gray-400">
                From
                <Input
                  type="month"
                  value={from}
                  onChange={(e) => e.target.value && setFrom(e.target.value)}
                  className="mt-1 h-10!"
                />
              </label>
              <label className="text-sm text-gray-700 dark:text-gray-400">
                To
                <Input
                  type="month"
                  value={to}
                  onChange={(e) => e.target.value && setTo(e.target.value)}
                  className="mt-1 h-10!"
                />
              </label>
            </>
          ) : tab === 'epf' ? (
            <label className="text-sm text-gray-700 dark:text-gray-400">
              Month
              <Input
                type="month"
                value={epfMonth}
                onChange={(e) => e.target.value && setEpfMonth(e.target.value)}
                className="mt-1 h-10!"
              />
            </label>
          ) : null}
          {tab !== 'advances' ? (
            <Button
              size="sm"
              onClick={() => void load(tab, params)}
              disabled={isLoading}
            >
              Show
            </Button>
          ) : null}
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={handlePrint}
            disabled={!table || table.rows.length === 0}
          >
            Print
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleCsv}
            disabled={!table || table.rows.length === 0}
          >
            Export to Excel
          </Button>
        </div>
      </div>

      {error ? <p className="text-sm text-error-500">{error}</p> : null}

      {isLoading ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">Loading…</p>
      ) : table ? (
        <div className="space-y-3">
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {table.subtitle}
          </p>
          {table.rows.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {table.empty}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
              <table className="min-w-full text-sm">
                <thead className="bg-gray-50 text-left text-xs uppercase tracking-wider text-gray-500 dark:bg-white/5 dark:text-gray-400">
                  <tr>
                    {table.columns.map((c) => (
                      <th
                        key={c.header}
                        className={`px-3 py-2 whitespace-nowrap ${c.align === 'right' ? 'text-right' : ''}`}
                      >
                        {c.header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {table.rows.map((row, i) => (
                    <tr key={i}>
                      {row.map((cell, j) => (
                        <td
                          key={j}
                          className={`px-3 py-2 whitespace-nowrap text-gray-700 dark:text-gray-300 ${table.columns[j]?.align === 'right' ? 'text-right tabular-nums' : ''}`}
                        >
                          {j === 0 && table.links?.[i] ? (
                            <Link
                              href={table.links[i]!}
                              className="font-medium text-gray-800 hover:text-brand-500 dark:text-white/90"
                            >
                              {cell}
                            </Link>
                          ) : (
                            cell
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                {table.totals ? (
                  <tfoot className="border-t border-gray-200 font-semibold dark:border-gray-700">
                    <tr>
                      {table.totals.map((cell, j) => (
                        <td
                          key={j}
                          className={`px-3 py-2 whitespace-nowrap text-gray-800 dark:text-white/90 ${table.columns[j]?.align === 'right' ? 'text-right tabular-nums' : ''}`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                ) : null}
              </table>
            </div>
          )}
          {table.note && table.rows.length > 0 ? (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {table.note}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
