'use client';

import AppLoader from '@/components/common/AppLoader';
import {
  getAuthSession,
  ROLE_DASHBOARD_ROUTE,
  type AuthSession,
} from '@/lib/auth';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import CashierNotesSection from './CashierNotesSection';

const isAccessibleRole = (role: AuthSession['user']['role']) =>
  role === 'cashier';

export default function CashierNotesModuleClient() {
  const router = useRouter();
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const init = async () => {
      const authSession = getAuthSession();
      if (!authSession) {
        router.replace('/signin');
        return;
      }

      if (!isAccessibleRole(authSession.user.role)) {
        router.replace(ROLE_DASHBOARD_ROUTE[authSession.user.role]);
        return;
      }

      setSession(authSession);
      setIsLoading(false);
    };

    void init();
  }, [router]);

  if (isLoading || !session) {
    return <AppLoader message="Loading notes..." />;
  }

  return <CashierNotesSection accessToken={session.accessToken} />;
}
