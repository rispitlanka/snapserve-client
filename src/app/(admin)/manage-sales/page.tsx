import SalesSummaryClient from '@/components/admin/SalesSummaryClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Sales Summary',
  description: 'View and search sales orders',
};

export default function ManageSalesPage() {
  return <SalesSummaryClient />;
}
