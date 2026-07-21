import CashierNotesModuleClient from '@/components/cashier/CashierNotesModuleClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Notes',
  description: 'View and manage cashier notes',
};

export default function ManageCashierNotesPage() {
  return <CashierNotesModuleClient />;
}
