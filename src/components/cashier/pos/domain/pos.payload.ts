import { computeOrderItemDiscountAmount, computeOrderItemNetTotal } from "../state/pos.selectors";
import type { POSDerived } from "../state/pos.types";
import {
    ORDER_TYPE_TO_API,
    PAYMENT_METHOD_TO_API,
    SERVICE_CHARGE_PERCENT,
    type SplitPaymentLine,
    type PaymentMethod,
    type POSState,
} from "../state/pos.types";

type BuildPayloadArgs = {
  method?: PaymentMethod;
  payments?: SplitPaymentLine[];
  state: POSState;
  derived: POSDerived;
  actorId: string;
  intent?: "DRAFT" | "FINAL";
  idempotencyKey?: string;
};

export const buildSalePayload = ({
  method,
  payments,
  state,
  derived,
  actorId,
  intent = "FINAL",
  idempotencyKey,
}: BuildPayloadArgs) => {
  const toMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
  const effectiveMethod: PaymentMethod = method ?? payments?.[0]?.method ?? "CASH";
  const posMethods: PaymentMethod[] =
    payments && payments.length > 0 ? payments.map((p) => p.method) : [effectiveMethod];
  const hasCreditTender = posMethods.some((m) => m === "CREDIT");
  const hasNonCreditTender = posMethods.some((m) => m !== "CREDIT");
  const normalizedPayments =
    payments && payments.length > 0
      ? payments.map((payment) => ({
          method: PAYMENT_METHOD_TO_API[payment.method],
          amount: intent === "DRAFT" ? 0 : toMoney(Math.max(payment.amount, 0)),
        }))
      : [
          {
            method: PAYMENT_METHOD_TO_API[effectiveMethod],
            amount: intent === "DRAFT" || effectiveMethod === "CREDIT" ? 0 : toMoney(derived.total),
          },
        ];
  const paymentStatus =
    intent === "DRAFT"
      ? "PENDING"
      : hasCreditTender && hasNonCreditTender
        ? "PARTIAL"
        : hasCreditTender && !hasNonCreditTender
          ? "CREDIT"
          : "PAID";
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
    // Avoid table hints on DRAFT — some backends infer table assignment from remarks/waiter and lock the table.
    // On FINAL dine-in with `tableId`, omit duplicate "Table:" remarks so the server does not open a second table binding.
    remarks:
      intent === "FINAL" &&
      derived.selectedTableName &&
      !(state.orderType === "DINEIN" && state.selectedTable)
        ? `Table: ${derived.selectedTableName}`
        : "",
    payments: normalizedPayments,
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

  // Only attach table / waiter on final checkout so KOT (DRAFT) does not open a table-bound bill.
  if (state.orderType === "DINEIN" && state.selectedTable && intent === "FINAL") payload.tableId = state.selectedTable;
  if (state.orderType === "DINEIN" && state.selectedWaiterId && intent === "FINAL") payload.waiterUserId = state.selectedWaiterId;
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

  // Backend create-sale DTO forbids lifecycle fields (e.g. orderStatus); omit them here.
  delete payload.status;
  delete payload.orderStatus;
  delete payload.order_status;

  return payload;
};
