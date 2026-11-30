'use client';

import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import {
  ATTENDANCE_COLOR,
  ATTENDANCE_SHORT,
  ATTENDANCE_STATUSES,
  WORKED_STATUSES,
  formatDayLabel,
  saveAttendanceDay,
  type AttendanceEmployee,
  type AttendanceRecord,
  type AttendanceStatus,
} from '@/lib/attendance';
import { getAuthSession } from '@/lib/auth';
import { ATTENDANCE_STATUS_LABELS } from '@/lib/employees';
import { useState } from 'react';
import toast from 'react-hot-toast';

type Props = {
  employee: AttendanceEmployee;
  date: string;
  record: AttendanceRecord | null;
  onClose: () => void;
  onSaved: () => void;
};

/**
 * Edit one employee's mark for one day (from the monthly grid or the
 * profile calendar). Mounted fresh each time it opens.
 */
export default function AttendanceDayEditModal({
  employee,
  date,
  record,
  onClose,
  onSaved,
}: Props) {
  const [status, setStatus] = useState<AttendanceStatus | null>(
    record?.status ?? null,
  );
  const [checkIn, setCheckIn] = useState(record?.checkIn ?? '');
  const [checkOut, setCheckOut] = useState(record?.checkOut ?? '');
  const [otHours, setOtHours] = useState(
    record?.otHours ? String(record.otHours) : '',
  );
  const [note, setNote] = useState(record?.note ?? '');
  const [isSaving, setIsSaving] = useState(false);

  const worked = status ? WORKED_STATUSES.has(status) : false;

  const save = async (clear = false) => {
    const session = getAuthSession();
    if (!session) return;
    const ot = Number(otHours || 0);
    if (!clear && (!Number.isFinite(ot) || ot < 0 || ot > 24)) {
      toast.error('OT hours must be between 0 and 24.');
      return;
    }
    if (!clear && !status) {
      toast.error('Choose a status.');
      return;
    }
    setIsSaving(true);
    try {
      if (clear) {
        await saveAttendanceDay(session.accessToken, date, [], [employee.id]);
      } else {
        await saveAttendanceDay(session.accessToken, date, [
          {
            employeeId: employee.id,
            status: status!,
            checkIn: worked && checkIn ? checkIn : null,
            checkOut: worked && checkOut ? checkOut : null,
            otHours: worked ? ot : 0,
            note: note.trim() || null,
          },
        ]);
      }
      toast.success(clear ? 'Mark removed.' : 'Saved.');
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} className="max-w-md p-4 sm:p-6">
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            {employee.fullName}
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {formatDayLabel(date)}
          </p>
        </div>

        <div
          role="radiogroup"
          aria-label="Status"
          className="grid grid-cols-2 gap-2 sm:grid-cols-3"
        >
          {ATTENDANCE_STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={status === s}
              onClick={() => setStatus(s)}
              className={`rounded-lg border px-3 py-2 text-left text-sm ${
                status === s
                  ? ATTENDANCE_COLOR[s]
                  : 'border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5'
              }`}
            >
              <span className="font-semibold">{ATTENDANCE_SHORT[s]}</span>{' '}
              {ATTENDANCE_STATUS_LABELS[s]}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-3">
          <label className="text-xs text-gray-600 dark:text-gray-400">
            In
            <Input
              type="time"
              value={checkIn}
              disabled={!worked}
              onChange={(e) => setCheckIn(e.target.value)}
              className="mt-1 h-10!"
            />
          </label>
          <label className="text-xs text-gray-600 dark:text-gray-400">
            Out
            <Input
              type="time"
              value={checkOut}
              disabled={!worked}
              onChange={(e) => setCheckOut(e.target.value)}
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
              value={otHours}
              disabled={!worked}
              onChange={(e) => setOtHours(e.target.value)}
              className="mt-1 h-10!"
            />
          </label>
        </div>
        <label className="block text-xs text-gray-600 dark:text-gray-400">
          Note
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="mt-1 h-10!"
          />
        </label>

        <div className="flex items-center justify-between gap-2">
          {record ? (
            <button
              type="button"
              onClick={() => void save(true)}
              disabled={isSaving}
              className="text-sm text-error-500 hover:underline disabled:opacity-50"
            >
              Remove mark
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={onClose}
              disabled={isSaving}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => void save()}
              disabled={isSaving || !status}
            >
              {isSaving ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
