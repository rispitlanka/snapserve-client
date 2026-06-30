import MenuSalesReportClient from '@/components/admin/reports/MenuSalesReportClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Product Summary Report',
  description: 'Menu item sales summary by category and date range',
};

export default function MenuSalesReportPage() {
  return <MenuSalesReportClient />;
}
