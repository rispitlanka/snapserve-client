import { request } from '../staff/request';
import type { AttendanceDay, AttendanceEntry, AttendanceMonth } from './types';

/**
 * Attendance (restaurant admin only). The backend already returns dates as
 * "YYYY-MM-DD", times as "HH:mm" and OT hours as numbers, so responses are
 * used as-is.
 */

export const getAttendanceDay = (
  accessToken: string,
  date: string,
): Promise<AttendanceDay> =>
  request<AttendanceDay>(
    accessToken,
    `/attendance?date=${encodeURIComponent(date)}`,
    { method: 'GET' },
    'Failed to load the attendance sheet.',
  );

export const saveAttendanceDay = (
  accessToken: string,
  date: string,
  records: AttendanceEntry[],
  clearEmployeeIds: string[] = [],
): Promise<AttendanceDay> =>
  request<AttendanceDay>(
    accessToken,
    '/attendance/bulk',
    {
      method: 'PUT',
      body: JSON.stringify({
        date,
        records,
        ...(clearEmployeeIds.length ? { clearEmployeeIds } : {}),
      }),
    },
    'Failed to save attendance.',
  );

export const getAttendanceMonth = (
  accessToken: string,
  month: string,
  employeeId?: string,
): Promise<AttendanceMonth> => {
  const params = new URLSearchParams({ month });
  if (employeeId) params.set('employeeId', employeeId);
  return request<AttendanceMonth>(
    accessToken,
    `/attendance/month?${params.toString()}`,
    { method: 'GET' },
    'Failed to load monthly attendance.',
  );
};
