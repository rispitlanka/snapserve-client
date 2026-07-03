import SuperadminRestaurantAddClient from '@/components/superadmin/SuperadminRestaurantAddClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Add Restaurant',
  description: 'Create a new restaurant profile',
};

export default function AddRestaurantPage() {
  return <SuperadminRestaurantAddClient />;
}
