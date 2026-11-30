'use client';

import Button from '@/components/ui/button/Button';
import {
  ATTENDANCE_COLOR,
  ATTENDANCE_SHORT,
  ATTENDANCE_STATUSES,
  formatMonthLabel,
  getAttendanceMonth,
  shiftMonth,
  todayLocal,
  type AttendanceEmployee,
  type AttendanceMonth,
  type AttendanceRecord,
} from '@/lib/attendance';
import { ROLE_DASHBOARD_ROUTE, getAuthSession } from '@/lib/auth';
import { ATTENDANCE_STATUS_LABELS } from '@/lib/employees';
import { downloadCsv } from '@/lib/export/csv';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import AttendanceDayEditModal from './AttendanceDayEditModal';

const isEmployedOn = (e: AttendanceEmployee, day: string) =>
  e.joinDate <= day && (!e.leaveDate || e.leaveDate >= day);

const weekdayOf = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
};

const WEEKDAY_INITIAL = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

type Editing = {
  employee: AttendanceEmployee;
  date: string;
  record: AttendanceRecord | null;
};

export default function MonthlyAttendanceClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [month, setMonth] = useState(() => todayLocal().slice(0, 7));
  const [data, setData] = useState<AttendanceMonth | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [editing, setEditing] = useState<Editing | null>(null);

  const load = useCallback(async (m: string) => {
    const session = getAuthSession();
    if (!session) return;
    setIsLoading(true);
    setLoadError('');
    try {
      setData(await getAttendanceMonth(session.accessToken, m));
    } catch (err) {
      setData(null);
      setLoadError(
        err instanceof Error ? err.message : 'Failed to load attendance.',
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
      await load(todayLocal().slice(0, 7));
    };
    void init();
  }, [router, load]);

  const goToMonth = (next: string) => {
    setMonth(next);
    void load(next);
  };

  const exportCsv = () => {
    if (!data || data.rows.length === 0) return;
    const headers = [
      'Code',
      'Name',
      'Designation',
      ...data.days.map((d) => d.slice(8)),
      ...ATTENDANCE_STATUSES.map((s) => ATTENDANCE_STATUS_LABELS[s]),
      'OT hours',
      'Not marked',
    ];
    const rows = data.rows.map((row) => [
      row.employee.employeeCode,
      row.employee.fullName,
      row.employee.designation,
      ...data.days.map((d) => {
        const cell = row.cells[d];
        if (cell) return ATTENDANCE_SHORT[cell.status];
        return isEmployedOn(row.employee, d) ? '' : '-';
      }),
      ...ATTENDANCE_STATUSES.map((s) => String(row.totals[s])),
      String(row.totals.otHours),
      String(row.unmarkedDates.length),
    ]);
    downloadCsv(`attendance-${data.month}`, headers, rows);
    toast.success('Exported. Open the file in Excel.');
  };

  if (!sessionReady) return null;

  const currentMonth = todayLocal().slice(0, 7);

  return (
    <section className="space-y-5 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Monthly attendance
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Click a day to change it.{' '}
            <Link href="/attendance" className="text-brand-500 hover:underline">
              Daily sheet
            </Link>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => goToMonth(shiftMonth(month, -1))}
            disabled={isLoading}
          >
            <span aria-hidden>←</span>
            <span className="sr-only">Previous month</span>
          </Button>
          <span className="min-w-36 text-center text-sm font-medium text-gray-800 dark:text-white/90">
            {formatMonthLabel(month)}
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => goToMonth(shiftMonth(month, 1))}
            disabled={isLoading || month >= currentMonth}
          >
            <span aria-hidden>→</span>
            <span className="sr-only">Next month</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={exportCsv}
            disabled={!data || data.rows.length === 0}
          >
            Export to Excel
          </Button>
        </div>
      </div>

      {data?.locked ? (
        <p className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700 dark:border-gray-700 dark:bg-white/5 dark:text-gray-300">
          {data.lockedMessage}
        </p>
      ) : data && data.totalUnmarked > 0 ? (
        <p className="rounded-lg border border-warning-200 bg-warning-50 px-4 py-3 text-sm text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-400">
          {data.totalUnmarked} working{' '}
          {data.totalUnmarked === 1 ? 'day is' : 'days are'} not marked yet.
          Payroll for this month can’t be finalized until every day is marked.
        </p>
      ) : null}

      <ul className="flex flex-wrap gap-2 text-xs" aria-label="Legend">
        {ATTENDANCE_STATUSES.map((s) => (
          <li
            key={s}
            className={`rounded border px-2 py-0.5 ${ATTENDANCE_COLOR[s]}`}
          >
            <span className="font-semibold">{ATTENDANCE_SHORT[s]}</span>{' '}
            {ATTENDANCE_STATUS_LABELS[s]}
          </li>
        ))}
        <li className="rounded border border-dashed border-warning-400 px-2 py-0.5 text-warning-700 dark:text-warning-400">
          ? Not marked
        </li>
      </ul>

      {isLoading ? (
        <p className="py-8 text-sm text-gray-500 dark:text-gray-400">
          Loading…
        </p>
      ) : loadError ? (
        <p className="py-8 text-sm">
          <span className="text-error-500">{loadError}</span>{' '}
          <button
            type="button"
            className="text-brand-500 underline"
            onClick={() => void load(month)}
          >
            Try again
          </button>
        </p>
      ) : !data || data.rows.length === 0 ? (
        <p className="py-8 text-sm text-gray-500 dark:text-gray-400">
          No one was employed in {formatMonthLabel(month)}.
        </p>
      ) : (
        // The grid scrolls sideways inside its frame; the page itself doesn't.
        <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
          <table className="min-w-full border-collapse text-xs">
            <thead>
              <tr className="bg-gray-50 dark:bg-white/5">
                <th
                  scope="col"
                  className="sticky left-0 z-10 min-w-40 bg-gray-50 px-3 py-2 text-left font-medium text-gray-600 dark:bg-gray-900 dark:text-gray-300"
                >
                  Employee
                </th>
                {data.days.map((d) => {
                  const sunday = weekdayOf(d) === 0;
                  return (
                    <th
                      key={d}
                      scope="col"
                      className={`min-w-8 px-0.5 py-1 text-center font-medium ${
                        sunday
                          ? 'text-error-500'
                          : 'text-gray-500 dark:text-gray-400'
                      } ${d === data.today ? 'bg-brand-50 dark:bg-brand-500/15' : ''}`}
                    >
                      <div>{WEEKDAY_INITIAL[weekdayOf(d)]}</div>
                      <div>{Number(d.slice(8))}</div>
                    </th>
                  );
                })}
                {ATTENDANCE_STATUSES.map((s) => (
                  <th
                    key={s}
                    scope="col"
                    title={ATTENDANCE_STATUS_LABELS[s]}
                    className="min-w-9 px-1 py-2 text-center font-medium text-gray-600 dark:text-gray-300"
                  >
                    {ATTENDANCE_SHORT[s]}
                  </th>
                ))}
                <th
                  scope="col"
                  className="min-w-10 px-1 py-2 text-center font-medium text-gray-600 dark:text-gray-300"
                >
                  OT
                </th>
                <th
                  scope="col"
                  title="Not marked"
                  className="min-w-9 px-1 py-2 text-center font-medium text-gray-600 dark:text-gray-300"
                >
                  ?
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {data.rows.map((row) => (
                <tr key={row.employee.id}>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 bg-white px-3 py-1.5 text-left font-normal dark:bg-gray-900"
                  >
                    <Link
                      href={`/manage-employees/${row.employee.id}`}
                      className="block truncate font-medium text-gray-800 hover:text-brand-500 dark:text-white/90"
                    >
                      {row.employee.fullName}
                    </Link>
                    <span className="text-gray-500 dark:text-gray-400">
                      {row.employee.designation}
                    </span>
                  </th>
                  {data.days.map((d) => {
                    const cell = row.cells[d];
                    const employed = isEmployedOn(row.employee, d);
                    const future = d > data.today;
                    const editable =
                      employed && !future && !data.locked && !cell?.locked;
                    const label = cell
                      ? `${ATTENDANCE_STATUS_LABELS[cell.status]}${cell.otHours ? `, ${cell.otHours} h OT` : ''}${cell.note ? ` · ${cell.note}` : ''}`
                      : employed && !future
                        ? 'Not marked'
                        : '';
                    return (
                      <td key={d} className="p-0.5 text-center">
                        {employed && !future ? (
                          <button
                            type="button"
                            disabled={!editable}
                            title={`${d}: ${label}`}
                            aria-label={`${row.employee.fullName}, ${d}: ${label}`}
                            onClick={() =>
                              setEditing({
                                employee: row.employee,
                                date: d,
                                record: cell ?? null,
                              })
                            }
                            className={`relative h-7 w-full min-w-7 rounded border font-semibold disabled:cursor-default ${
                              cell
                                ? ATTENDANCE_COLOR[cell.status]
                                : 'border-dashed border-warning-400 text-warning-600 dark:text-warning-400'
                            }`}
                          >
                            {cell ? ATTENDANCE_SHORT[cell.status] : '?'}
                            {cell && (cell.otHours > 0 || cell.note) ? (
                              <span
                                aria-hidden
                                className="absolute top-0.5 right-0.5 h-1 w-1 rounded-full bg-current"
                              />
                            ) : null}
                          </button>
                        ) : (
                          <span className="block h-7" aria-hidden />
                        )}
                      </td>
                    );
                  })}
                  {ATTENDANCE_STATUSES.map((s) => (
                    <td
                      key={s}
                      className="px-1 text-center text-gray-700 tabular-nums dark:text-gray-300"
                    >
                      {row.totals[s] || ''}
                    </td>
                  ))}
                  <td className="px-1 text-center text-gray-700 tabular-nums dark:text-gray-300">
                    {row.totals.otHours || ''}
                  </td>
                  <td
                    className={`px-1 text-center tabular-nums ${
                      row.unmarkedDates.length
                        ? 'font-semibold text-warning-600 dark:text-warning-400'
                        : 'text-gray-400'
                    }`}
                  >
                    {row.unmarkedDates.length || ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing ? (
        <AttendanceDayEditModal
          employee={editing.employee}
          date={editing.date}
          record={editing.record}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load(month);
          }}
        />
      ) : null}
    </section>
  );
}
