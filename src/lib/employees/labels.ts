import { formatMoney } from '@/lib/format';
import type {
  AttendanceStatus,
  EmployeeStatus,
  EmploymentType,
  PayType,
} from './types';

export const PAY_TYPE_LABELS: Record<PayType, string> = {
  MONTHLY: 'Monthly salary',
  DAILY: 'Daily wage',
  HOURLY: 'Hourly wage',
};

const PAY_TYPE_UNITS: Record<PayType, string> = {
  MONTHLY: 'month',
  DAILY: 'day',
  HOURLY: 'hour',
};

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  PERMANENT: 'Permanent',
  CONTRACT: 'Contract',
  CASUAL: 'Casual',
};

export const EMPLOYEE_STATUS_LABELS: Record<EmployeeStatus, string> = {
  ACTIVE: 'Active',
  RESIGNED: 'Resigned',
  TERMINATED: 'Terminated',
};

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  PRESENT: 'Present',
  ABSENT: 'Absent',
  HALF_DAY: 'Half day',
  PAID_LEAVE: 'Paid leave',
  UNPAID_LEAVE: 'Unpaid leave',
  DAY_OFF: 'Day off',
  HOLIDAY: 'Holiday',
};

/** "Rs. 45,000.00 / month" */
export const formatPayRate = (rate: number, payType: PayType): string =>
  `Rs. ${formatMoney(rate)} / ${PAY_TYPE_UNITS[payType]}`;

export const EMPLOYEE_STATUS_BADGE_COLOR: Record<
  EmployeeStatus,
  'success' | 'light' | 'error'
> = {
  ACTIVE: 'success',
  RESIGNED: 'light',
  TERMINATED: 'error',
};
