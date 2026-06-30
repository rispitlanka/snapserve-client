import type { Metadata } from 'next';
import PublicOrdersClient from '@/components/cashier/PublicOrdersClient';

export const metadata: Metadata = {
  title: 'Pending Summary',
  description: 'Pending online orders for restaurant admin and cashier',
};

export default function PublicOrdersPage() {
  return <PublicOrdersClient />;
}
