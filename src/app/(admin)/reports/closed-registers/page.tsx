import ClosedRegistersReportClient from '@/components/admin/reports/ClosedRegistersReportClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Closed Register History',
  description:
    'View financial summaries for closed register accounts by register and date range',
};

export default function ClosedRegistersReportPage() {
  return <ClosedRegistersReportClient />;
}
