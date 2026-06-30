import SuperadminRestaurantEditClient from '@/components/superadmin/SuperadminRestaurantEditClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Edit Restaurant',
  description: 'Edit restaurant profile details',
};

type EditRestaurantPageProps = {
  params: Promise<{ restaurantId: string }>;
};

export default async function EditRestaurantPage({
  params,
}: EditRestaurantPageProps) {
  const { restaurantId } = await params;

  return <SuperadminRestaurantEditClient restaurantId={restaurantId} />;
}
