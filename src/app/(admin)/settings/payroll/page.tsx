import PayrollSettingsClient from '@/components/admin/payroll/PayrollSettingsClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Payroll settings',
  description: 'Working days, overtime and EPF/ETF rates',
};

export default function PayrollSettingsPage() {
  return <PayrollSettingsClient />;
}
