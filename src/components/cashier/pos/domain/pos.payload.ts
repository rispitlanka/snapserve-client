import {
  ORDER_TYPE_TO_API,
  PAYMENT_METHOD_TO_API,
  SERVICE_CHARGE_PERCENT,
  type PaymentMethod,
  type POSState,
} from "../state/pos.types";
import type { POSDerived } from "../state/pos.types";

type BuildPayloadArgs = {
  method: PaymentMethod;
  state: POSState;
  derived: POSDerived;
  actorId: string;
};

export const buildSalePayload = ({ method, state, derived, actorId }: BuildPayloadArgs) => {
  const paymentStatus = method === "CREDIT" ? "PENDING" : "PAID";
  const paymentMethodForApi = PAYMENT_METHOD_TO_API[method];

  const lineItems = state.orderItems.map((item) => {
    const lineGross = item.price * item.quantity;
    return {
      id: item.menuItemId,
      name: item.name,
      variantId: item.variantId || "",
      variantName: item.variantName || "",
      price: item.price,
      quantity: item.quantity,
      discount: 0,
      netAmount: lineGross,
      returnedAmount: 0,
      addons: (item.addons ?? []).map((addon) => ({
        addonId: String(addon.id),
        name: addon.name,
        price: addon.price,
        quantity: 1,
      })),
    };
  });

  const payload: Record<string, unknown> = {
    items: lineItems,
    billTotal: derived.subtotal,
    billDiscount: {
      type: "AMOUNT",
      value: derived.discountAmount,
    },
    vatAmount: derived.vatAmount,
    serviceChargePercent: SERVICE_CHARGE_PERCENT,
    extraCharges: [
      {
        reason: "Service Charge",
        amount: derived.serviceChargeAmount,
      },
    ],
    totalAmount: derived.total,
    saleType: ORDER_TYPE_TO_API[state.orderType],
    returnedAmount: 0,
    remarks: derived.selectedTableName ? `Table: ${derived.selectedTableName}` : "",
    payments: [
      {
        method: paymentMethodForApi,
        amount: derived.total,
      },
    ],
    paymentStatus,
    loyaltyPointsUsed: 0,
    idempotencyKey: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
  };

  if (state.orderType === "DINEIN" && state.selectedTable) payload.tableId = state.selectedTable;
  if (state.orderType === "DINEIN" && state.selectedWaiterId) payload.waiterUserId = state.selectedWaiterId;
  if (actorId) {
    payload.placedByUserId = actorId;
    payload.receivedByUserId = actorId;
  }

  if (state.selectedCustomer) {
    payload.customer = {
      id: state.selectedCustomer.id,
      name: state.selectedCustomer.name,
      mobileNumber: state.selectedCustomer.mobileNumber,
    };
  }

  return payload;
};
