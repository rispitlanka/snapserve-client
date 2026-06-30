'use client';

import AppLoader from '@/components/common/AppLoader';
import dynamic from 'next/dynamic';

const PrintConfigClient = dynamic(
  () => import('@/components/superadmin/PrintConfigClient'),
  {
    ssr: false,
    loading: () => <AppLoader message="Loading global print templates…" />,
  },
);

export default function PrintConfigPageClient() {
  return <PrintConfigClient />;
}
