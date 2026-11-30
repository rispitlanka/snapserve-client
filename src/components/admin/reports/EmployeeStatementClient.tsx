'use client';

import SearchableSelect from '@/components/form/SearchableSelect';
import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { ADVANCE_SOURCE_LABELS } from '@/lib/advances';
import {
  ATTENDANCE_STATUSES,
  formatDayLabel,
  formatMonthLabel,
  shiftMonth,
  todayLocal,
} from '@/lib/attendance';
import { ROLE_DASHBOARD_ROUTE, getAuthSession } from '@/lib/auth';
import {
  ATTENDANCE_STATUS_LABELS,
  EMPLOYEE_STATUS_LABELS,
  formatPayRate,
  listEmployees,
  type EmployeeListRow,
} from '@/lib/employees';
import { downloadCsv } from '@/lib/export/csv';
import { buildReportPrintHtml } from '@/lib/export/reportPrint';
import { formatMoney } from '@/lib/format';
import {
  fetchEmployeeStatement,
  type EmployeeStatement,
} from '@/lib/payroll/reports';
import { openPrintWindow } from '@/lib/print/openPrintWindow';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type Range = { from: string; to: string };

const lastDayOf = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

const presets = (): { label: string; range: Range }[] => {
  const today = todayLocal();
  const month = today.slice(0, 7);
  const last = shiftMonth(month, -1);
  return [
    { label: 'This month', range: { from: `${month}-01`, to: today } },
    { label: 'Last month', range: { from: `${last}-01`, to: lastDayOf(last) } },
    {
      label: 'This year',
      range: { from: `${today.slice(0, 4)}-01-01`, to: today },
    },
  ];
};

function Card({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-800">
      <dt className="text-xs text-gray-500 dark:text-gray-400">{label}</dt>
      <dd className="mt-1 text-lg font-semibold text-gray-800 tabular-nums dark:text-white/90">
        {value}
      </dd>
    </div>
  );
}

function Block({
  title,
  empty,
  head,
  rows,
  foot,
}: {
  title: string;
  empty: string;
  head: { label: string; right?: boolean }[];
  rows: React.ReactNode[][];
  foot?: React.ReactNode[];
}) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
        {title}
      </h2>
      {rows.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">{empty}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase tracking-wider text-gray-500 dark:bg-white/5 dark:text-gray-400">
              <tr>
                {head.map((h) => (
                  <th
                    key={h.label}
                    className={`px-3 py-2 ${h.right ? 'text-right' : ''}`}
                  >
                    {h.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {rows.map((cells, i) => (
                <tr key={i}>
                  {cells.map((c, j) => (
                    <td
                      key={j}
                      className={`px-3 py-2 text-gray-700 dark:text-gray-300 ${head[j]?.right ? 'text-right tabular-nums' : ''}`}
                    >
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {foot ? (
              <tfoot className="border-t border-gray-200 font-semibold dark:border-gray-700">
                <tr>
                  {foot.map((c, j) => (
                    <td
                      key={j}
                      className={`px-3 py-2 text-gray-800 dark:text-white/90 ${head[j]?.right ? 'text-right tabular-nums' : ''}`}
                    >
                      {c}
                    </td>
                  ))}
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      )}
    </section>
  );
}

export default function EmployeeStatementClient({
  initialEmployeeId,
}: {
  initialEmployeeId?: string;
}) {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [employees, setEmployees] = useState<EmployeeListRow[]>([]);
  const [employeeId, setEmployeeId] = useState(initialEmployeeId ?? '');
  const [range, setRange] = useState<Range>(() => presets()[0].range);
  const [statement, setStatement] = useState<EmployeeStatement | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const run = useCallback(async (id: string, r: Range) => {
    const session = getAuthSession();
    if (!session || !id) return;
    if (!r.from || !r.to || r.from > r.to) {
      setError('Choose a from date on or before the to date.');
      return;
    }
    setIsLoading(true);
    setError('');
    try {
      setStatement(
        await fetchEmployeeStatement(session.accessToken, id, r.from, r.to),
      );
    } catch (err) {
      setStatement(null);
      setError(err instanceof Error ? err.message : 'Failed to load.');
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
      try {
        // Every status: statements are often needed for people who left.
        setEmployees(await listEmployees(session.accessToken));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load.');
      }
      if (initialEmployeeId) await run(initialEmployeeId, presets()[0].range);
    };
    void init();
  }, [router, run, initialEmployeeId]);

  const options = useMemo(
    () =>
      employees.map((e) => ({
        value: e.id,
        label: `${e.fullName} · ${e.employeeCode}${e.status === 'ACTIVE' ? '' : ` (${EMPLOYEE_STATUS_LABELS[e.status].toLowerCase()})`}`,
      })),
    [employees],
  );

  const s = statement;
  const leaveDays = s
    ? s.attendance.ABSENT +
      s.attendance.PAID_LEAVE +
      s.attendance.UNPAID_LEAVE +
      s.attendance.HALF_DAY * 0.5
    : 0;
  const subtitle = s
    ? `${s.employee.fullName} (${s.employee.employeeCode}) · ${formatDayLabel(s.from)} – ${formatDayLabel(s.to)}`
    : '';

  /** Each block as [title, headers, rows] for print and CSV. */
  const sections = (st: EmployeeStatement) => [
    {
      title: 'Attendance',
      columns: [
        { header: 'Status' },
        { header: 'Days', align: 'right' as const },
      ],
      rows: [
        ...ATTENDANCE_STATUSES.map((k) => [
          ATTENDANCE_STATUS_LABELS[k],
          String(st.attendance[k]),
        ]),
        ['OT hours', String(st.attendance.otHours)],
      ],
    },
    {
      title: 'Leave and absence',
      columns: [{ header: 'Date' }, { header: 'Status' }, { header: 'Note' }],
      rows: st.leaveDates.map((l) => [
        l.date,
        ATTENDANCE_STATUS_LABELS[l.status],
        l.note ?? '',
      ]),
    },
    {
      title: 'Advances given',
      columns: [
        { header: 'Date' },
        { header: 'Paid from' },
        { header: 'Reason' },
        { header: 'Amount', align: 'right' as const },
      ],
      rows: st.advances.map((a) => [
        a.date,
        `${ADVANCE_SOURCE_LABELS[a.source]}${a.registerName ? ` (${a.registerName})` : ''}`,
        a.reason ?? '',
        formatMoney(a.amount),
      ]),
    },
    {
      title: 'Advance recoveries',
      columns: [
        { header: 'Payroll' },
        { header: 'Recovered', align: 'right' as const },
      ],
      rows: st.recoveries.map((r) => [
        formatMonthLabel(r.periodMonth),
        formatMoney(r.amount),
      ]),
    },
    {
      title: 'Additions and deductions',
      columns: [
        { header: 'Month' },
        { header: 'Item' },
        { header: 'Amount', align: 'right' as const },
      ],
      rows: st.adjustments.map((a) => [
        formatMonthLabel(a.periodMonth),
        a.label,
        `${a.kind === 'DEDUCTION' ? '−' : '+'}${formatMoney(a.amount)}`,
      ]),
    },
    {
      title: 'Salary',
      columns: [
        { header: 'Month' },
        { header: 'Gross', align: 'right' as const },
        { header: 'Deductions', align: 'right' as const },
        { header: 'Net', align: 'right' as const },
        { header: 'Paid' },
      ],
      rows: st.payslips.map((p) => [
        formatMonthLabel(p.periodMonth),
        formatMoney(p.gross),
        formatMoney(p.deductions),
        formatMoney(p.net),
        p.paidAt
          ? `${p.paidAt.slice(0, 10)}${p.paidSource ? ` · ${ADVANCE_SOURCE_LABELS[p.paidSource]}` : ''}`
          : 'Not paid',
      ]),
    },
    {
      title: 'Advance balance',
      columns: [{ header: '' }, { header: 'Rs.', align: 'right' as const }],
      rows: [
        ['Owed at start', formatMoney(st.advanceBalance.opening)],
        ['Given', formatMoney(st.advanceBalance.given)],
        ['Recovered', formatMoney(st.advanceBalance.recovered)],
        ['Owed at end', formatMoney(st.advanceBalance.closing)],
      ],
    },
  ];

  const handlePrint = () => {
    if (!s) return;
    openPrintWindow(
      buildReportPrintHtml({
        title: 'Employee statement',
        subtitle: `${subtitle} · ${s.employee.designation} · ${formatPayRate(s.employee.basicRate, s.employee.payType)}`,
        sections: sections(s),
      }),
      'Employee statement',
    );
  };

  const handleCsv = () => {
    if (!s) return;
    const rows = sections(s).flatMap((sec) =>
      sec.rows.map((r) => [sec.title, ...r]),
    );
    downloadCsv(
      `statement-${s.employee.employeeCode}-${s.from}-to-${s.to}`,
      ['Section', 'A', 'B', 'C', 'D', 'E'],
      rows,
    );
    toast.success('Exported. Open the file in Excel.');
  };

  if (!sessionReady) return null;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div>
        <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
          Employee statement
        </h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Attendance, leave, advances and salary for one person over any dates.
          Payslips are included when their month falls in the range.
        </p>
      </div>

      <div className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[2fr_1fr_1fr_auto] md:items-end">
          <div>
            <span className="mb-1 block text-sm text-gray-700 dark:text-gray-400">
              Employee
            </span>
            <SearchableSelect
              options={options}
              value={employeeId}
              onChange={setEmployeeId}
              placeholder="Choose an employee"
              searchPlaceholder="Search name or code"
              emptyMessage="No employees"
            />
          </div>
          <label className="text-sm text-gray-700 dark:text-gray-400">
            From
            <Input
              type="date"
              value={range.from}
              onChange={(e) =>
                setRange((r) => ({ ...r, from: e.target.value }))
              }
              className="mt-1 h-10!"
            />
          </label>
          <label className="text-sm text-gray-700 dark:text-gray-400">
            To
            <Input
              type="date"
              value={range.to}
              onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
              className="mt-1 h-10!"
            />
          </label>
          <Button
            size="sm"
            onClick={() => void run(employeeId, range)}
            disabled={!employeeId || isLoading}
          >
            {isLoading ? 'Loading…' : 'Show'}
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {presets().map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setRange(p.range);
                if (employeeId) void run(employeeId, p.range);
              }}
              className="rounded-full border border-gray-200 px-3 py-1 text-xs text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {error ? <p className="text-sm text-error-500">{error}</p> : null}

      {s ? (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-lg font-semibold text-gray-800 dark:text-white/90">
                <Link
                  href={`/manage-employees/${s.employee.id}`}
                  className="hover:text-brand-500"
                >
                  {s.employee.fullName}
                </Link>
              </p>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {s.employee.employeeCode} · {s.employee.designation} ·{' '}
                {formatPayRate(s.employee.basicRate, s.employee.payType)} ·
                joined {formatDayLabel(s.employee.joinDate)}
                {s.employee.leaveDate
                  ? ` · left ${formatDayLabel(s.employee.leaveDate)}`
                  : ''}{' '}
                · {EMPLOYEE_STATUS_LABELS[s.employee.status]}
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={handlePrint}>
                Print
              </Button>
              <Button size="sm" variant="outline" onClick={handleCsv}>
                Export to Excel
              </Button>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Card
              label="Days present"
              value={String(s.attendance.PRESENT + s.attendance.HALF_DAY * 0.5)}
            />
            <Card label="Leave / absent days" value={String(leaveDays)} />
            <Card
              label="Advances taken"
              value={formatMoney(s.totals.advancesGiven)}
            />
            <Card
              label="Net salary paid"
              value={formatMoney(s.totals.netPaid)}
            />
            <Card
              label="Advance owed at end"
              value={formatMoney(s.advanceBalance.closing)}
            />
          </dl>

          {sections(s).map((sec) => (
            <Block
              key={sec.title}
              title={sec.title}
              empty="Nothing in this period."
              head={sec.columns.map((c) => ({
                label: c.header,
                right: c.align === 'right',
              }))}
              rows={sec.rows}
              foot={
                sec.title === 'Advances given' && s.advances.length
                  ? ['Total', '', '', formatMoney(s.totals.advancesGiven)]
                  : sec.title === 'Salary' && s.payslips.length
                    ? [
                        'Total',
                        formatMoney(s.totals.gross),
                        '',
                        formatMoney(s.totals.net),
                        '',
                      ]
                    : undefined
              }
            />
          ))}
        </>
      ) : !isLoading && !error ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Choose an employee and dates, then Show.
        </p>
      ) : null}
    </section>
  );
}
