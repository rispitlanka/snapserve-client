'use client';

import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import {
  ATTENDANCE_COLOR,
  ATTENDANCE_SHORT,
  ATTENDANCE_STATUSES,
  WORKED_STATUSES,
  formatDayLabel,
  getAttendanceDay,
  saveAttendanceDay,
  shiftDate,
  todayLocal,
  type AttendanceDay,
  type AttendanceEntry,
  type AttendanceRecord,
  type AttendanceStatus,
} from '@/lib/attendance';
import { ROLE_DASHBOARD_ROUTE, getAuthSession } from '@/lib/auth';
import { ATTENDANCE_STATUS_LABELS } from '@/lib/employees';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type Draft = {
  status: AttendanceStatus | null;
  checkIn: string;
  checkOut: string;
  otHours: string;
  note: string;
  /** Status filled in from the person's last marked day, not by the admin. */
  prefilled: boolean;
};

const fromRecord = (
  record: AttendanceRecord | null,
  lastStatus: AttendanceStatus | null,
): Draft =>
  record
    ? {
        status: record.status,
        checkIn: record.checkIn ?? '',
        checkOut: record.checkOut ?? '',
        otHours: record.otHours ? String(record.otHours) : '',
        note: record.note ?? '',
        prefilled: false,
      }
    : {
        status: lastStatus,
        checkIn: '',
        checkOut: '',
        otHours: '',
        note: '',
        prefilled: lastStatus !== null,
      };

const sameAsRecord = (draft: Draft, record: AttendanceRecord | null) => {
  if (!record) return draft.status === null;
  return (
    draft.status === record.status &&
    draft.checkIn === (record.checkIn ?? '') &&
    draft.checkOut === (record.checkOut ?? '') &&
    Number(draft.otHours || 0) === record.otHours &&
    draft.note.trim() === (record.note ?? '')
  );
};

const hasDetails = (d: Draft) =>
  Boolean(d.checkIn || d.checkOut || Number(d.otHours) > 0 || d.note.trim());

const buildDrafts = (sheet: AttendanceDay): Record<string, Draft> =>
  Object.fromEntries(
    sheet.rows.map((r) => [r.employee.id, fromRecord(r.record, r.lastStatus)]),
  );

export default function AttendanceSheetClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [date, setDate] = useState(todayLocal);
  const [sheet, setSheet] = useState<AttendanceDay | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [touched, setTouched] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async (day: string) => {
    const session = getAuthSession();
    if (!session) return;
    setIsLoading(true);
    setLoadError('');
    try {
      const data = await getAttendanceDay(session.accessToken, day);
      setSheet(data);
      setDrafts(buildDrafts(data));
      setExpanded(
        new Set(
          data.rows
            .filter((r) => r.record && hasDetails(fromRecord(r.record, null)))
            .map((r) => r.employee.id),
        ),
      );
      setTouched(false);
    } catch (err) {
      setSheet(null);
      setLoadError(
        err instanceof Error ? err.message : 'Failed to load the sheet.',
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
      await load(todayLocal());
    };
    void init();
  }, [router, load]);

  // Warn before leaving the page with edits the admin made but didn't save.
  useEffect(() => {
    if (!touched) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [touched]);

  const readOnly = !sheet || sheet.locked || sheet.isFuture;

  const changes = useMemo(() => {
    if (!sheet) return { records: [] as AttendanceEntry[], clear: [] };
    const records: AttendanceEntry[] = [];
    const clear: string[] = [];
    for (const row of sheet.rows) {
      const draft = drafts[row.employee.id];
      if (!draft || sameAsRecord(draft, row.record)) continue;
      if (draft.status === null) {
        if (row.record) clear.push(row.employee.id);
        continue;
      }
      const worked = WORKED_STATUSES.has(draft.status);
      records.push({
        employeeId: row.employee.id,
        status: draft.status,
        checkIn: worked && draft.checkIn ? draft.checkIn : null,
        checkOut: worked && draft.checkOut ? draft.checkOut : null,
        otHours: worked ? Number(draft.otHours || 0) : 0,
        note: draft.note.trim() || null,
      });
    }
    return { records, clear };
  }, [sheet, drafts]);

  const changeCount = changes.records.length + changes.clear.length;

  const counts = useMemo(() => {
    const result: Record<AttendanceStatus | 'UNMARKED', number> = {
      PRESENT: 0,
      ABSENT: 0,
      HALF_DAY: 0,
      PAID_LEAVE: 0,
      UNPAID_LEAVE: 0,
      DAY_OFF: 0,
      HOLIDAY: 0,
      UNMARKED: 0,
    };
    for (const d of Object.values(drafts)) {
      result[d.status ?? 'UNMARKED'] += 1;
    }
    return result;
  }, [drafts]);

  const prefilledCount = Object.values(drafts).filter(
    (d) => d.prefilled,
  ).length;

  const update = (employeeId: string, patch: Partial<Draft>) => {
    setDrafts((prev) => ({
      ...prev,
      [employeeId]: { ...prev[employeeId], ...patch, prefilled: false },
    }));
    setTouched(true);
  };

  const goToDate = (next: string) => {
    if (!next || next === date) return;
    if (
      touched &&
      !window.confirm('You have unsaved changes on this day. Discard them?')
    ) {
      return;
    }
    setDate(next);
    void load(next);
  };

  const markAllPresent = () => {
    setDrafts((prev) =>
      Object.fromEntries(
        Object.entries(prev).map(([id, d]) => [
          id,
          { ...d, status: 'PRESENT' as const, prefilled: false },
        ]),
      ),
    );
    setTouched(true);
  };

  const handleSave = async () => {
    const session = getAuthSession();
    if (!session || !sheet || changeCount === 0) return;

    for (const entry of changes.records) {
      if (
        !Number.isFinite(entry.otHours) ||
        entry.otHours < 0 ||
        entry.otHours > 24
      ) {
        const name = sheet.rows.find((r) => r.employee.id === entry.employeeId)
          ?.employee.fullName;
        toast.error(`${name}: OT hours must be between 0 and 24.`);
        return;
      }
    }

    setIsSaving(true);
    try {
      const data = await saveAttendanceDay(
        session.accessToken,
        sheet.date,
        changes.records,
        changes.clear,
      );
      setSheet(data);
      setDrafts(buildDrafts(data));
      setTouched(false);
      toast.success(
        `Saved ${changeCount} ${changeCount === 1 ? 'change' : 'changes'} for ${formatDayLabel(data.date)}.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!sessionReady) return null;

  const today = todayLocal();

  return (
    <section className="space-y-5 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Attendance
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Mark each employee for the day, then save.{' '}
            <Link
              href="/attendance/monthly"
              className="text-brand-500 hover:underline"
            >
              Monthly view
            </Link>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => goToDate(shiftDate(date, -1))}
            disabled={isLoading || isSaving}
          >
            <span aria-hidden>←</span>
            <span className="sr-only">Previous day</span>
          </Button>
          <Input
            id="attendance-date"
            type="date"
            value={date}
            max={today}
            onChange={(e) => goToDate(e.target.value)}
            className="h-10!"
          />
          <Button
            size="sm"
            variant="outline"
            onClick={() => goToDate(shiftDate(date, 1))}
            disabled={isLoading || isSaving || date >= today}
          >
            <span aria-hidden>→</span>
            <span className="sr-only">Next day</span>
          </Button>
          {date !== today ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => goToDate(today)}
              disabled={isLoading || isSaving}
            >
              Today
            </Button>
          ) : null}
        </div>
      </div>

      {sheet?.locked ? (
        <p className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700 dark:border-gray-700 dark:bg-white/5 dark:text-gray-300">
          {sheet.lockedMessage}
        </p>
      ) : sheet?.isFuture ? (
        <p className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700 dark:border-gray-700 dark:bg-white/5 dark:text-gray-300">
          This date is in the future. Attendance can be marked on the day or
          afterwards.
        </p>
      ) : null}

      {sheet && sheet.rows.length > 0 ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-gray-600 dark:text-gray-400">
            <span className="font-medium text-gray-800 dark:text-white/90">
              {formatDayLabel(sheet.date)}
            </span>
            {' · '}
            {counts.PRESENT} present · {counts.ABSENT} absent
            {counts.UNMARKED > 0 ? (
              <span className="text-warning-600 dark:text-warning-400">
                {' '}
                · {counts.UNMARKED} not marked
              </span>
            ) : null}
          </p>
          {!readOnly ? (
            <Button size="sm" variant="outline" onClick={markAllPresent}>
              Mark all present
            </Button>
          ) : null}
        </div>
      ) : null}

      {!readOnly && prefilledCount > 0 ? (
        <p className="rounded-lg border border-blue-light-200 bg-blue-light-50 px-4 py-3 text-sm text-blue-light-700 dark:border-blue-light-500/30 dark:bg-blue-light-500/10 dark:text-blue-light-400">
          {prefilledCount} unmarked{' '}
          {prefilledCount === 1 ? 'employee was' : 'employees were'} filled in
          from their last marked day (dashed outline). Check them, then save.
        </p>
      ) : null}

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
            onClick={() => void load(date)}
          >
            Try again
          </button>
        </p>
      ) : !sheet || sheet.rows.length === 0 ? (
        <p className="py-8 text-sm text-gray-500 dark:text-gray-400">
          No one was employed on this date.{' '}
          <Link href="/manage-employees" className="text-brand-500 underline">
            Add employees
          </Link>
        </p>
      ) : (
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
          {sheet.rows.map((row) => {
            const id = row.employee.id;
            const draft = drafts[id];
            if (!draft) return null;
            const rowLocked = readOnly || row.record?.locked === true;
            const worked = draft.status
              ? WORKED_STATUSES.has(draft.status)
              : false;
            const isOpen = expanded.has(id);
            const changed = !sameAsRecord(draft, row.record);

            return (
              <li key={id} className="space-y-3 p-3 sm:p-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-gray-800 dark:text-white/90">
                      {row.employee.fullName}
                      {changed && !rowLocked ? (
                        <span
                          className="ml-2 inline-block h-2 w-2 rounded-full bg-brand-500 align-middle"
                          title="Unsaved change"
                        />
                      ) : null}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {row.employee.employeeCode} · {row.employee.designation}
                      {!draft.status ? ' · not marked' : ''}
                    </p>
                  </div>

                  <div
                    role="radiogroup"
                    aria-label={`Attendance for ${row.employee.fullName}`}
                    className="flex flex-wrap gap-1.5"
                  >
                    {ATTENDANCE_STATUSES.map((status) => {
                      const selected = draft.status === status;
                      return (
                        <button
                          key={status}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          title={ATTENDANCE_STATUS_LABELS[status]}
                          disabled={rowLocked}
                          onClick={() =>
                            update(id, {
                              status:
                                selected && !draft.prefilled ? null : status,
                            })
                          }
                          className={`min-w-11 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed ${
                            selected
                              ? `${ATTENDANCE_COLOR[status]} ${draft.prefilled ? 'border-dashed' : ''}`
                              : 'border-gray-200 text-gray-500 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-white/5'
                          } ${rowLocked && !selected ? 'opacity-40' : ''}`}
                        >
                          {ATTENDANCE_SHORT[status]}
                          <span className="sr-only">
                            {' '}
                            {ATTENDANCE_STATUS_LABELS[status]}
                          </span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() =>
                        setExpanded((prev) => {
                          const next = new Set(prev);
                          if (next.has(id)) next.delete(id);
                          else next.add(id);
                          return next;
                        })
                      }
                      className="rounded-lg px-2 py-1.5 text-xs text-gray-500 hover:text-brand-500 dark:text-gray-400"
                    >
                      {isOpen
                        ? 'Hide details'
                        : hasDetails(draft)
                          ? 'Details •'
                          : 'Details'}
                    </button>
                  </div>
                </div>

                {isOpen ? (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <label className="text-xs text-gray-600 dark:text-gray-400">
                      In
                      <Input
                        type="time"
                        value={draft.checkIn}
                        disabled={rowLocked || !worked}
                        onChange={(e) =>
                          update(id, { checkIn: e.target.value })
                        }
                        className="mt-1 h-10!"
                      />
                    </label>
                    <label className="text-xs text-gray-600 dark:text-gray-400">
                      Out
                      <Input
                        type="time"
                        value={draft.checkOut}
                        disabled={rowLocked || !worked}
                        onChange={(e) =>
                          update(id, { checkOut: e.target.value })
                        }
                        className="mt-1 h-10!"
                      />
                    </label>
                    <label className="text-xs text-gray-600 dark:text-gray-400">
                      OT hours
                      <Input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max="24"
                        step={0.25}
                        value={draft.otHours}
                        disabled={rowLocked || !worked}
                        onChange={(e) =>
                          update(id, { otHours: e.target.value })
                        }
                        className="mt-1 h-10!"
                      />
                    </label>
                    <label className="col-span-2 text-xs text-gray-600 sm:col-span-1 dark:text-gray-400">
                      Note
                      <Input
                        value={draft.note}
                        disabled={rowLocked}
                        onChange={(e) => update(id, { note: e.target.value })}
                        placeholder="Reason, cover shift…"
                        className="mt-1 h-10!"
                      />
                    </label>
                    {!worked && draft.status ? (
                      <p className="col-span-2 text-xs text-gray-500 sm:col-span-4 dark:text-gray-400">
                        Times and OT apply only to days worked (present, half
                        day, or working on a day off or holiday).
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {!readOnly && sheet && sheet.rows.length > 0 ? (
        <div className="sticky bottom-0 -mx-4 flex items-center justify-between gap-3 border-t border-gray-200 bg-white px-4 py-3 sm:-mx-6 sm:px-6 dark:border-gray-800 dark:bg-gray-900">
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {changeCount === 0
              ? 'No unsaved changes'
              : `${changeCount} unsaved ${changeCount === 1 ? 'change' : 'changes'}`}
          </p>
          <div className="flex gap-2">
            {touched ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void load(date)}
                disabled={isSaving}
              >
                Discard
              </Button>
            ) : null}
            <Button
              size="sm"
              onClick={() => void handleSave()}
              disabled={isSaving || changeCount === 0}
            >
              {isSaving ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
