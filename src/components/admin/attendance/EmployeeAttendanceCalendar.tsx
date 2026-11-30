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
  type AttendanceMonth,
  type AttendanceRecord,
} from '@/lib/attendance';
import { getAuthSession } from '@/lib/auth';
import { ATTENDANCE_STATUS_LABELS } from '@/lib/employees';
import { useCallback, useEffect, useState } from 'react';
import AttendanceDayEditModal from './AttendanceDayEditModal';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const weekdayOf = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
};

/** One employee's month as a calendar, with totals. Used on the profile. */
export default function EmployeeAttendanceCalendar({
  employeeId,
}: {
  employeeId: string;
}) {
  const [month, setMonth] = useState(() => todayLocal().slice(0, 7));
  const [data, setData] = useState<AttendanceMonth | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [editing, setEditing] = useState<{
    date: string;
    record: AttendanceRecord | null;
  } | null>(null);

  const load = useCallback(
    async (m: string) => {
      const session = getAuthSession();
      if (!session) return;
      setIsLoading(true);
      setLoadError('');
      try {
        setData(await getAttendanceMonth(session.accessToken, m, employeeId));
      } catch (err) {
        setData(null);
        setLoadError(
          err instanceof Error ? err.message : 'Failed to load attendance.',
        );
      } finally {
        setIsLoading(false);
      }
    },
    [employeeId],
  );

  useEffect(() => {
    const init = async () => {
      await load(todayLocal().slice(0, 7));
    };
    void init();
  }, [load]);

  const goToMonth = (next: string) => {
    setMonth(next);
    void load(next);
  };

  const row = data?.rows[0];
  const currentMonth = todayLocal().slice(0, 7);
  const leadingBlanks = data ? weekdayOf(data.days[0]) : 0;

  return (
    <div className="space-y-4">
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
      </div>

      {isLoading ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">Loading…</p>
      ) : loadError ? (
        <p className="text-sm text-error-500">{loadError}</p>
      ) : !data || !row ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Not employed in {formatMonthLabel(month)}.
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            {ATTENDANCE_STATUSES.map((s) => (
              <div
                key={s}
                className="rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-800"
              >
                <dt className="text-xs text-gray-500 dark:text-gray-400">
                  {ATTENDANCE_STATUS_LABELS[s]}
                </dt>
                <dd className="text-lg font-semibold text-gray-800 tabular-nums dark:text-white/90">
                  {row.totals[s]}
                </dd>
              </div>
            ))}
            <div className="rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-800">
              <dt className="text-xs text-gray-500 dark:text-gray-400">
                OT hours
              </dt>
              <dd className="text-lg font-semibold text-gray-800 tabular-nums dark:text-white/90">
                {row.totals.otHours}
              </dd>
            </div>
          </dl>

          {row.unmarkedDates.length > 0 && !data.locked ? (
            <p className="text-sm text-warning-700 dark:text-warning-400">
              {row.unmarkedDates.length}{' '}
              {row.unmarkedDates.length === 1 ? 'day' : 'days'} not marked.
            </p>
          ) : null}
          {data.locked ? (
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {data.lockedMessage}
            </p>
          ) : null}

          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {WEEKDAYS.map((w) => (
              <div
                key={w}
                className="py-1 font-medium text-gray-500 dark:text-gray-400"
              >
                {w}
              </div>
            ))}
            {Array.from({ length: leadingBlanks }, (_, i) => (
              <div key={`blank-${i}`} aria-hidden />
            ))}
            {data.days.map((d) => {
              const cell = row.cells[d];
              const employed =
                row.employee.joinDate <= d &&
                (!row.employee.leaveDate || row.employee.leaveDate >= d);
              const future = d > data.today;
              const editable =
                employed && !future && !data.locked && !cell?.locked;
              const label = cell
                ? ATTENDANCE_STATUS_LABELS[cell.status]
                : employed && !future
                  ? 'Not marked'
                  : '';
              return (
                <button
                  key={d}
                  type="button"
                  disabled={!editable}
                  onClick={() => setEditing({ date: d, record: cell ?? null })}
                  aria-label={`${d}: ${label}`}
                  title={cell?.note ?? label}
                  className={`flex min-h-14 flex-col items-center justify-center rounded-lg border p-1 disabled:cursor-default ${
                    cell
                      ? ATTENDANCE_COLOR[cell.status]
                      : employed && !future
                        ? 'border-dashed border-warning-400 text-warning-600 dark:text-warning-400'
                        : 'border-transparent text-gray-300 dark:text-gray-600'
                  }`}
                >
                  <span className="text-[11px] opacity-70">
                    {Number(d.slice(8))}
                  </span>
                  <span className="font-semibold">
                    {cell
                      ? ATTENDANCE_SHORT[cell.status]
                      : employed && !future
                        ? '?'
                        : ''}
                  </span>
                  {cell && cell.otHours > 0 ? (
                    <span className="text-[10px]">+{cell.otHours}h</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </>
      )}

      {editing && row ? (
        <AttendanceDayEditModal
          employee={row.employee}
          date={editing.date}
          record={editing.record}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load(month);
          }}
        />
      ) : null}
    </div>
  );
}
