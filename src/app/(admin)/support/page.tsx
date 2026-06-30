import SupportClient from '@/components/support/SupportClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Support',
  description: 'Contact SnapServe support on WhatsApp',
};

export default function SupportPage() {
  return <SupportClient />;
}
