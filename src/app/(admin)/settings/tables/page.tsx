import TablesClient from '@/components/admin/TablesClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Tables',
  description: 'Manage dining tables',
};

export default function TablesPage() {
  return <TablesClient />;
}
