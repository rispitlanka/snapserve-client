import DeliverySettingsClient from '@/components/admin/DeliverySettingsClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Delivery',
  description: 'Manage restaurant delivery location and zones',
};

export default function DeliverySettingsPage() {
  return <DeliverySettingsClient />;
}
