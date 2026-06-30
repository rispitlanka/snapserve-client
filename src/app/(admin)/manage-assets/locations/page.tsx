import AssetsLocationsClient from '@/components/admin/AssetsLocationsClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Asset Locations',
  description: 'Manage asset locations',
};

export default function ManageAssetsLocationsPage() {
  return <AssetsLocationsClient />;
}
