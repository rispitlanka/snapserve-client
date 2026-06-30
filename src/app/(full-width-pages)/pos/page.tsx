import type { Metadata } from 'next';
import POSNewBillClient from '@/components/cashier/pos/POSNewBillClient';

export const metadata: Metadata = {
  title: 'POS',
  description: 'Fullscreen cashier POS screen',
};

export default function POSPage() {
  return <POSNewBillClient />;
}
