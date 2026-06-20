export type ExpenseCategory =
  | "CLEANING"
  | "RENT"
  | "UTILITIES"
  | "SALARY"
  | "TRANSPORT"
  | "MAINTENANCE"
  | "MARKETING"
  | "OTHER"
  | string;

export type ExpensePaymentMethod =
  | "CASH"
  | "CARD"
  | "BANK_TRANSFER"
  | "GCASH"
  | "MAYA"
  | "CHEQUE"
  | "CREDIT"
  | string;

export type ExpenseCreatedBy = {
  id: string;
  name: string;
};

export type Expense = {
  id: string;
  restaurantId?: string;
  expenseDate?: string;
  refNo?: string;
  payeeName?: string;
  description?: string;
  category?: ExpenseCategory;
  paymentMethod?: ExpensePaymentMethod;
  amount?: string | number;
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
  category: ExpenseCategory;
  paymentMethod: ExpensePaymentMethod;
  amount: number;
  registerId?: string;
};

export type UpdateExpensePayload = Partial<CreateExpensePayload>;

export type DeleteExpenseResult = {
  success: boolean;
  message: string;
};
