import AssetsItemsClient from '@/components/admin/AssetsItemsClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Asset Items',
  description: 'Manage asset items',
};

export default function ManageAssetsItemsPage() {
  return <AssetsItemsClient />;
}
