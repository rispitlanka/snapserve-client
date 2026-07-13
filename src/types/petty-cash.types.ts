export type PettyCashEntryType = 'EXPENSE' | 'REIMBURSEMENT' | string;

export type PettyCashReimbursementSource = 'BANK' | 'REGISTER';

export type PettyCashSummary = {
  hasOpeningBalance?: boolean;
  openingAmount?: number | null;
  runningBalance?: number | null;
} & Record<string, unknown>;

export type PettyCashEntry = {
  id: string;
  registerId?: string;
  type?: PettyCashEntryType;
  date?: string;
  amount?: number | string;
  description?: string;
  receiptNumber?: string;
  payeeName?: string;
  reimbursementSource?: PettyCashReimbursementSource;
  reimbursementRegisterId?: string;
  /** When true, the related register session is closed — entry should be read-only. */
  isRegisterClosed?: boolean;
} & Record<string, unknown>;

export type SetOpeningBalancePayload = {
  registerId: string;
  amount: number;
};

export type CreatePettyCashEntryPayload = {
  registerId: string;
  type: PettyCashEntryType;
  date: string;
  amount: number;
  receiptNumber: string;
  payeeName: string;
  description: string;
  reimbursementSource: PettyCashReimbursementSource;
  reimbursementRegisterId: string;
};

export type UpdatePettyCashEntryPayload = CreatePettyCashEntryPayload;

export type ListPettyCashEntriesScope = 'current' | 'all';

export type DeletePettyCashEntryResult = {
  success: boolean;
  message: string;
};
