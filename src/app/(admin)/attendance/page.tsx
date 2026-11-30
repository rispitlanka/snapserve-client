import AttendanceSheetClient from '@/components/admin/attendance/AttendanceSheetClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Attendance',
  description: 'Daily attendance sheet for employees',
};

export default function AttendancePage() {
  return <AttendanceSheetClient />;
}
