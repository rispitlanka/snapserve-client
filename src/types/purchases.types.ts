/** Line item for POST /purchases */
export type CreatePurchaseLineItem = {
  inventoryItemId: string;
  itemName: string;
  quantity: number;
  description: string;
  purchasePrice: number;
  sellingPrice: number;
  total: number;
};

/** Body for POST /purchases (restaurant admin) */
export type CreatePurchasePayload = {
  supplierId: string;
  receiveDate: string;
  creditDueDate?: string;
  notes: string;
  refNo: string;
  paymentMethod: string;
  subTotal: number;
  items: CreatePurchaseLineItem[];
  registerId?: string;
};

/** Body for PATCH /purchases/{id}/credit-settlement */
export type CreditSettlementPayload = {
  amount: number;
  method: string;
  note: string;
  registerId?: string;
};

/** Body for POST /purchases/{id}/returns */
export type CreatePurchaseReturnPayload = {
  lines: Array<{ purchaseItemId: string; quantity: number }>;
  reason?: string;
  /** Needed only when part of the return is refunded. */
  refundMethod?: 'CASH' | 'BANK_TRANSFER';
  /** Register (with an open session) that receives a CASH refund. */
  registerId?: string;
};

/** Body for PATCH /purchases/returns/{returnId}/cancel */
export type CancelPurchaseReturnPayload = {
  reason?: string;
};

/** Shape of draft payload persisted by /purchases/drafts endpoints. */
export type PurchaseDraftPayload = {
  supplierId?: string;
  receiveDate?: string;
  paymentMethod?: string;
  creditDueDate?: string;
  notes?: string;
  refNo?: string;
  subTotal?: number | string;
  items?: Array<Record<string, unknown>>;
  registerId?: string;
} & Record<string, unknown>;

/** POST /purchases/drafts body; backend may also accept {}. */
export type CreatePurchaseDraftPayload = {
  payload?: PurchaseDraftPayload;
};

/** PATCH /purchases/drafts/{id} body. */
export type UpdatePurchaseDraftPayload = {
  payload: PurchaseDraftPayload;
};

/** Draft record returned by draft endpoints (normalized id + passthrough fields). */
export type PurchaseDraft = {
  id: string;
  payload?: PurchaseDraftPayload;
} & Record<string, unknown>;

/** GET /purchases — normalized list row (extra fields pass through from API). */
export type Purchase = {
  id: string;
  /** When true, cash was taken from a register session that is now closed. */
  isRegisterClosed?: boolean;
} & Record<string, unknown>;
