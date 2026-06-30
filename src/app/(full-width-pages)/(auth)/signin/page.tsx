import SignInForm from '@/components/auth/SignInForm';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Restaurent POS',
  description: 'This is Next.js Signin Page SnapServe Dashboard Template',
};

export default function SignIn() {
  return <SignInForm />;
}
