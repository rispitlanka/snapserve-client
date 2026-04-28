import { computeOrderItemDiscountAmount, computeOrderItemNetTotal } from "../state/pos.selectors";
import type { POSDerived } from "../state/pos.types";
import {
    ORDER_TYPE_TO_API,
    PAYMENT_METHOD_TO_API,
    SERVICE_CHARGE_PERCENT,
    type PaymentMethod,
    type POSState,
} from "../state/pos.types";

type BuildPayloadArgs = {
  method: PaymentMethod;
  state: POSState;
  derived: POSDerived;
  actorId: string;
  intent?: "DRAFT" | "FINAL";
  idempotencyKey?: string;
};

export const buildSalePayload = ({
  method,
  state,
  derived,
  actorId,
  intent = "FINAL",
  idempotencyKey,
}: BuildPayloadArgs) => {
  const toMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
  const paymentStatus = intent === "DRAFT" ? "PENDING" : method === "CREDIT" ? "CREDIT" : "PAID";
  const paymentMethodForApi = PAYMENT_METHOD_TO_API[method];
  const normalizedDiscountAmount = toMoney(Math.max(derived.discountAmount, 0));

  const lineItems = state.orderItems.map((item) => {
    const lineDiscountAmount = toMoney(computeOrderItemDiscountAmount(item));
    const lineNet = toMoney(computeOrderItemNetTotal(item));
    return {
      id: item.menuItemId,
      name: item.name,
      variantId: item.variantId || "",
      variantName: item.variantName || "",
      price: toMoney(item.price),
      quantity: item.quantity,
      discount: lineDiscountAmount,
      netAmount: lineNet,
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
    billTotal: toMoney(derived.subtotal),
    vatAmount: toMoney(derived.vatAmount),
    serviceChargePercent: SERVICE_CHARGE_PERCENT,
    extraCharges: [],
    totalAmount: toMoney(derived.total),
    saleType: ORDER_TYPE_TO_API[state.orderType],
    returnedAmount: 0,
    remarks: derived.selectedTableName ? `Table: ${derived.selectedTableName}` : "",
    payments: [
      {
        method: paymentMethodForApi,
        amount: intent === "DRAFT" || method === "CREDIT" ? 0 : toMoney(derived.total),
      },
    ],
    paymentStatus,
    loyaltyPointsUsed: 0,
    idempotencyKey:
      idempotencyKey ||
      state.activeOrders.find((order) => order.id === state.activeOrderId)?.idempotencyKey ||
      (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`),
  };

  if (normalizedDiscountAmount > 0) {
    payload.billDiscount = {
      type: state.discountType === "PERCENT" ? "PERCENTAGE" : "AMOUNT",
      value:
        state.discountType === "PERCENT"
          ? toMoney(Math.min(Math.max(state.discountPercent, 0), 100))
          : normalizedDiscountAmount,
    };
  }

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

  const customerName = state.deliveryCustomerName.trim();
  const customerMobile = state.deliveryCustomerMobile.trim();
  const deliveryAddress = state.deliveryAddress.trim();
  if (customerName) payload.customerName = customerName;
  if (customerMobile) payload.customerMobile = customerMobile;
  if (deliveryAddress) payload.deliveryAddress = deliveryAddress;

  return payload;
};
