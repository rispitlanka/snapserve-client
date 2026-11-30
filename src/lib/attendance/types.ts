import type {
  AttendanceStatus,
  EmployeeStatus,
  PayType,
} from '@/lib/employees/types';

export type { AttendanceStatus };

export type AttendanceEmployee = {
  id: string;
  employeeCode: string;
  fullName: string;
  designation: string;
  payType: PayType;
  joinDate: string;
  leaveDate: string | null;
  status: EmployeeStatus;
};

export type AttendanceRecord = {
  status: AttendanceStatus;
  /** "HH:mm", Sri Lanka time */
  checkIn: string | null;
  checkOut: string | null;
  otHours: number;
  note: string | null;
  /** Locked by a finalized payroll run. */
  locked: boolean;
};

export type AttendanceDayRow = {
  employee: AttendanceEmployee;
  record: AttendanceRecord | null;
  /** Most recent status before this date (last 31 days), for pre-filling. */
  lastStatus: AttendanceStatus | null;
};

export type AttendanceDay = {
  date: string;
  isFuture: boolean;
  locked: boolean;
  lockedMessage: string | null;
  rows: AttendanceDayRow[];
};

export type AttendanceEntry = {
  employeeId: string;
  status: AttendanceStatus;
  checkIn: string | null;
  checkOut: string | null;
  otHours: number;
  note: string | null;
};

export type AttendanceTotals = Record<AttendanceStatus, number> & {
  otHours: number;
};

export type AttendanceMonthRow = {
  employee: AttendanceEmployee;
  cells: Record<string, AttendanceRecord>;
  totals: AttendanceTotals;
  employedDays: number;
  unmarkedDates: string[];
};

export type AttendanceMonth = {
  month: string;
  days: string[];
  today: string;
  locked: boolean;
  lockedMessage: string | null;
  totalUnmarked: number;
  rows: AttendanceMonthRow[];
};
