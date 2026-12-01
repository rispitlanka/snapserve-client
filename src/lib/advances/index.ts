export {
  createAdvance,
  describeRegister,
  drawerShortfall,
  listAdvances,
  listOpenRegisters,
  newIdempotencyKey,
  voidAdvance,
} from './api';

export type * from './types';

import type { AdvanceRecoveryMode, AdvanceSource } from './types';

export const ADVANCE_SOURCE_LABELS: Record<AdvanceSource, string> = {
  REGISTER_CASH: 'Register cash',
  BANK: 'Bank transfer',
  OTHER: 'Other',
};

export const RECOVERY_MODE_LABELS: Record<AdvanceRecoveryMode, string> = {
  FULL_NEXT_PAYROLL: 'All from next salary',
  MONTHLY_INSTALLMENT: 'Monthly installments',
};
