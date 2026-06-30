import SignUpForm from '@/components/auth/SignUpForm';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Restaurent POS',
  description: 'This is Next.js SignUp Page SnapServe Dashboard Template',
  // other metadata
};

export default function SignUp() {
  return <SignUpForm />;
}
