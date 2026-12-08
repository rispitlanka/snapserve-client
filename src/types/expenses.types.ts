export type ExpensePaymentMethod =
  | 'CASH'
  | 'CARD'
  | 'BANK_TRANSFER'
  | 'GCASH'
  | 'MAYA'
  | 'CHEQUE'
  | 'CREDIT'
  | string;

export type ExpenseCreatedBy = {
  id: string;
  name: string;
};

export type ExpenseCategory = {
  id: string;
  name: string;
  status: boolean;
  createdAt?: string;
  updatedAt?: string;
  _count?: { expenses: number };
};

export type Expense = {
  id: string;
  restaurantId?: string;
  expenseDate?: string;
  refNo?: string;
  payeeName?: string;
  description?: string;
  categoryId?: string;
  category?: ExpenseCategory | string;
  paymentMethod?: ExpensePaymentMethod;
  amount?: string | number;
  register?: { id: string; name: string } | null;
  registerAccount?: { closedAt: string | null } | null;
  createdByUserId?: string;
  createdAt?: string;
  updatedAt?: string;
  createdBy?: ExpenseCreatedBy;
} & Record<string, unknown>;

export type CreateExpensePayload = {
  expenseDate: string;
  refNo: string;
  payeeName: string;
  description: string;
  categoryId: string;
  paymentMethod: ExpensePaymentMethod;
  amount: number;
  registerId?: string;
};

export type UpdateExpensePayload = Partial<CreateExpensePayload>;

export type CreateExpenseCategoryPayload = {
  name: string;
};

export type UpdateExpenseCategoryPayload = {
  name?: string;
  status?: boolean;
};

export type DeleteExpenseResult = {
  success: boolean;
  message: string;
};
