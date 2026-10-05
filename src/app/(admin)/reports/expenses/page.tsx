import ExpenseReportClient from '@/components/admin/reports/ExpenseReportClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Expense Report - SnapServe',
  description: 'View expenses and overall expenditure.',
};

export default function ExpenseReportPage() {
  return <ExpenseReportClient />;
}
