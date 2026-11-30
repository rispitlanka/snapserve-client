import PayrollReportsClient from '@/components/admin/reports/PayrollReportsClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Payroll reports',
  description: 'Payroll summary, outstanding advances and EPF/ETF',
};

export default function PayrollReportsPage() {
  return <PayrollReportsClient />;
}
