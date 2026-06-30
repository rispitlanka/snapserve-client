import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

export const metadata: Metadata = {
  title: 'Super Admin Settings',
  description: 'Super admin settings entry point',
};

export default function SuperAdminSettingsPage() {
  redirect('/super-admin/settings/print-config');
}
