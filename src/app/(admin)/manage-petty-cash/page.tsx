import PettyCashModuleClient from '@/components/cashier/PettyCashModuleClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Petty Cash',
  description: 'Manage petty cash expenses and reimbursements by register',
};

export default function ManagePettyCashPage() {
  return <PettyCashModuleClient />;
}
