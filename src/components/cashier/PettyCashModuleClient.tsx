'use client';

import AppLoader from '@/components/common/AppLoader';
import {
  getAuthSession,
  ROLE_DASHBOARD_ROUTE,
  type AuthSession,
} from '@/lib/auth';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import PettyCashSection from './PettyCashSection';

const isAccessibleRole = (role: AuthSession['user']['role']) =>
  role === 'cashier';

export default function PettyCashModuleClient() {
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
    return <AppLoader message="Loading petty cash..." />;
  }

  const registerId = session.user.registerId || session.registerId || undefined;
  return (
    <PettyCashSection
      accessToken={session.accessToken}
      registerId={registerId}
    />
  );
}
