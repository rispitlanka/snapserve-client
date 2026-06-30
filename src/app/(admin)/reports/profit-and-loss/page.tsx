import ProfitAndLossReportClient from '@/components/admin/reports/ProfitAndLossReportClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Profit & Loss Report',
  description: 'Restaurant profit and loss summary by date range',
};

export default function ProfitAndLossReportPage() {
  return <ProfitAndLossReportClient />;
}
