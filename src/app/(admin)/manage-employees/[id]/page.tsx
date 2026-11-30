import EmployeeProfileClient from '@/components/admin/employees/EmployeeProfileClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Employee',
  description: 'Employee profile',
};

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function EmployeeProfilePage({ params }: PageProps) {
  const { id } = await params;
  return <EmployeeProfileClient employeeId={id} />;
}
