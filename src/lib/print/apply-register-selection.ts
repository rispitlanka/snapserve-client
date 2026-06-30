import {
  resolveSessionAfterRegisterSelection,
  type AuthSession,
} from '@/lib/auth';
import { persistRegisterPrintCacheFromResponse } from './register-print-cache';

/**
 * Apply POST /auth/select-register: refresh session tokens and cache BILL/KOT HTML locally.
 */
export const applyRegisterSelection = (
  raw: unknown,
  fallbackSession: AuthSession,
  registerId: string,
  registerName?: string,
): AuthSession => {
  const session = resolveSessionAfterRegisterSelection(
    raw,
    fallbackSession,
    registerId,
    registerName,
  );

  persistRegisterPrintCacheFromResponse(
    raw,
    session.user.restaurantId,
    registerId,
  );

  return session;
};
