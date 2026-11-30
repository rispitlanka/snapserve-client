import EmployeesClient from '@/components/admin/employees/EmployeesClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Employees',
  description: 'Staff records for attendance and payroll',
};

export default function ManageEmployeesPage() {
  return <EmployeesClient />;
}
