export type CashierNote = {
  id: string;
  restaurantId?: string;
  createdByUserId?: string;
  title?: string;
  content?: string;
  createdAt?: string;
  updatedAt?: string;
} & Record<string, unknown>;

export type CreateCashierNotePayload = {
  title: string;
  content: string;
};

export type UpdateCashierNotePayload = {
  title: string;
  content: string;
};

export type DeleteCashierNoteResult = {
  success: boolean;
  message: string;
};
