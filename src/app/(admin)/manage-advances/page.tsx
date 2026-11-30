import AdvancesClient from '@/components/admin/advances/AdvancesClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Salary advances',
  description: 'Advances given to employees and what is still owed',
};

export default function ManageAdvancesPage() {
  return <AdvancesClient />;
}
