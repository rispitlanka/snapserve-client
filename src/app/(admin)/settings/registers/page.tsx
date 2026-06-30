import RegistersClient from '@/components/admin/RegistersClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Registers',
  description: 'Manage POS registers and terminals',
};

export default function RegistersPage() {
  return <RegistersClient />;
}
