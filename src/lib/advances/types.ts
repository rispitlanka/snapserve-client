export type AdvanceSource = 'REGISTER_CASH' | 'BANK' | 'OTHER';
export type AdvanceRecoveryMode = 'FULL_NEXT_PAYROLL' | 'MONTHLY_INSTALLMENT';

export type Advance = {
  id: string;
  employee: {
    id: string;
    employeeCode: string;
    fullName: string;
    designation: string;
  };
  /** "YYYY-MM-DD" */
  date: string;
  amount: number;
  recoveredAmount: number;
  balance: number;
  reason: string | null;
  source: AdvanceSource;
  registerId: string | null;
  registerName: string | null;
  recoveryMode: AdvanceRecoveryMode;
  installmentAmount: number | null;
  isSettled: boolean;
  createdAt: string;
};

export type CreateAdvancePayload = {
  employeeId: string;
  date: string;
  amount: number;
  reason?: string;
  source: AdvanceSource;
  registerId?: string;
  recoveryMode: AdvanceRecoveryMode;
  installmentAmount?: number;
  /** Same key on a retry returns the first advance instead of paying twice. */
  idempotencyKey: string;
};

export type OpenRegister = {
  registerId: string;
  name: string;
  openedAt: string;
  openedBy: string;
  /** Cash the system expects in the drawer now (same figure as the close). */
  cashInDrawer: number;
};
