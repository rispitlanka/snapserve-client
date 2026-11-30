import MonthlyAttendanceClient from '@/components/admin/attendance/MonthlyAttendanceClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Monthly attendance',
  description: 'Employees by day for a month, with totals',
};

export default function MonthlyAttendancePage() {
  return <MonthlyAttendanceClient />;
}
