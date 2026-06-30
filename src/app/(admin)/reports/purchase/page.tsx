import PurchaseReportClient from '@/components/admin/reports/PurchaseReportClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Purchase Report - SnapServe',
  description: 'View purchased inventory items and expenditure.',
};

export default function PurchaseReportPage() {
  return <PurchaseReportClient />;
}
