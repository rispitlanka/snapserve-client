import PayrollRunsClient from '@/components/admin/payroll/PayrollRunsClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Payroll',
  description: 'Monthly payroll runs',
};

export default function PayrollPage() {
  return <PayrollRunsClient />;
}
