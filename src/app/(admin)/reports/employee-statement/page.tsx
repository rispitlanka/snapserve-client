import EmployeeStatementClient from '@/components/admin/reports/EmployeeStatementClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Employee statement',
  description: 'One employee’s attendance, advances and salary over a period',
};

type PageProps = {
  searchParams: Promise<{ employeeId?: string | string[] }>;
};

export default async function EmployeeStatementPage({
  searchParams,
}: PageProps) {
  const { employeeId } = await searchParams;
  return (
    <EmployeeStatementClient
      initialEmployeeId={Array.isArray(employeeId) ? employeeId[0] : employeeId}
    />
  );
}
