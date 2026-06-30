import SalesReportClient from '@/components/admin/reports/SalesReportClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Sales Report',
  description: 'Restaurant sales report by register and date range',
};

export default function SalesReportPage() {
  return <SalesReportClient />;
}
