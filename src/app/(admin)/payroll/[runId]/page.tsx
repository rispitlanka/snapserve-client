import PayrollRunClient from '@/components/admin/payroll/PayrollRunClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Payroll run',
  description: 'Payslips for one month',
};

type PageProps = {
  params: Promise<{ runId: string }>;
};

export default async function PayrollRunPage({ params }: PageProps) {
  const { runId } = await params;
  return <PayrollRunClient runId={runId} />;
}
