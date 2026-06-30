import InventoryUsageReportClient from '@/components/admin/reports/InventoryUsageReportClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Inventory Usage Report',
  description: 'Daily inventory consumption from sales',
};

export default function InventoryUsageReportPage() {
  return <InventoryUsageReportClient />;
}
