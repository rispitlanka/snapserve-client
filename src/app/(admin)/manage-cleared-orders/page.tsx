import ClearedOrdersClient from '@/components/admin/ClearedOrdersClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Cleared Orders',
  description: 'Orders printed to kitchen and then cleared from Current Order',
};

export default function ManageClearedOrdersPage() {
  return <ClearedOrdersClient />;
}
