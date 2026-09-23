import {
  computeOrderItemDiscountAmount,
  computeOrderItemNetTotal,
} from '../state/pos.selectors';
import type { POSDerived } from '../state/pos.types';
import {
  ORDER_TYPE_TO_API,
  PAYMENT_METHOD_TO_API,
  type PaymentMethod,
  type POSState,
  type SplitPaymentLine,
} from '../state/pos.types';

type BuildPayloadArgs = {
  method?: PaymentMethod;
  payments?: SplitPaymentLine[];
  state: POSState;
  derived: POSDerived;
  actorId: string;
  intent?: 'DRAFT' | 'FINAL';
  idempotencyKey?: string;
};

export const buildSalePayload = ({
  method,
  payments,
  state,
  derived,
  actorId,
  intent = 'FINAL',
  idempotencyKey,
}: BuildPayloadArgs) => {
  const toMoney = (value: number) =>
    Math.round((value + Number.EPSILON) * 100) / 100;
  const effectiveMethod: PaymentMethod =
    method ?? payments?.[0]?.method ?? 'CASH';
  const includePaymentDetails = intent !== 'DRAFT';
  const normalizedPayments = includePaymentDetails
    ? payments !== undefined
      ? payments
          .filter((payment) => payment.method !== 'CREDIT')
          .map((payment) => ({
            method: PAYMENT_METHOD_TO_API[payment.method],
            amount: toMoney(Math.max(payment.amount, 0)),
          }))
          .filter((payment) => payment.amount > 0)
      : [
          {
            method: PAYMENT_METHOD_TO_API[effectiveMethod],
            amount: effectiveMethod === 'CREDIT' ? 0 : toMoney(derived.total),
          },
        ]
    : [];
  const paymentStatus = includePaymentDetails
    ? derived.total > 0 &&
      normalizedPayments.reduce((sum, payment) => sum + payment.amount, 0) +
        0.01 <
        derived.total
      ? 'CREDIT'
      : 'PAID'
    : 'PENDING';
  const normalizedDiscountAmount = toMoney(Math.max(derived.discountAmount, 0));

  const lineItems = state.orderItems.map((item) => {
    const lineDiscountAmount = toMoney(computeOrderItemDiscountAmount(item));
    const lineNet = toMoney(computeOrderItemNetTotal(item));
    const menuItemId = item.menuItemId?.trim() || item.id?.trim() || '';
    return {
      // `id` / `menuItemId` are catalog ids — never the server order-line id (see order-line.ts).
      id: menuItemId,
      name: item.name,
      variantId: item.variantId || '',
      variantName: item.variantName || '',
      price: toMoney(item.price),
      quantity: item.quantity,
      discount: lineDiscountAmount,
      netAmount: lineNet,
      returnedAmount: 0,
      addons: (item.addons ?? []).map((addon) => ({
        addonId: String(addon.id),
        name: addon.name,
        price: toMoney(addon.price),
        quantity: 1,
      })),
    };
  });

  const billDiscountValue =
    state.discountType === 'PERCENT'
      ? toMoney(Math.min(Math.max(state.discountPercent, 0), 100))
      : normalizedDiscountAmount;

  const payload: Record<string, unknown> = {
    items: lineItems,
    billTotal: toMoney(derived.subtotal),
    billDiscount: {
      type: state.discountType === 'PERCENT' ? 'PERCENTAGE' : 'AMOUNT',
      value: billDiscountValue,
    },
    vatAmount: toMoney(derived.vatAmount),
    serviceChargePercent:
      state.serviceChargeEnabled && state.serviceChargeType === 'PERCENTAGE'
        ? state.serviceChargeValue
        : 0,
    serviceChargeType: state.serviceChargeType,
    serviceChargeValue: state.serviceChargeEnabled
      ? state.serviceChargeValue
      : 0,
    serviceChargeAmount: toMoney(derived.serviceChargeAmount),
    extraCharges: (state.extraCharges ?? []).map((ec) => ({
      reason: ec.reason.trim(),
      amount: toMoney(ec.amount),
    })),
    totalAmount: toMoney(derived.total),
    saleType: ORDER_TYPE_TO_API[state.orderType],
    returnedAmount: 0,
    // Avoid table hints on DRAFT — some backends infer table assignment from remarks/waiter and lock the table.
    // On FINAL dine-in with `tableId`, omit duplicate "Table:" remarks so the server does not open a second table binding.
    remarks:
      intent === 'FINAL' &&
      derived.selectedTableName &&
      !(state.orderType === 'DINEIN' && state.selectedTable)
        ? `Table: ${derived.selectedTableName}`
        : '',
    loyaltyPointsUsed: 0,
    idempotencyKey:
      idempotencyKey ||
      state.activeOrders.find((order) => order.id === state.activeOrderId)
        ?.idempotencyKey ||
      (globalThis.crypto?.randomUUID?.() ??
        `${Date.now()}-${Math.random().toString(36).slice(2)}`),
  };

  payload.payments = includePaymentDetails ? normalizedPayments : [];
  payload.paymentStatus = paymentStatus;

  // Persist dine-in table / waiter whenever explicitly selected (DRAFT and FINAL).
  if (state.orderType === 'DINEIN' && state.selectedTable)
    payload.tableId = state.selectedTable;
  if (state.orderType === 'DINEIN' && state.selectedWaiterId)
    payload.waiterUserId = state.selectedWaiterId;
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
  if (customerName) payload.customerName = customerName;
  if (customerMobile) payload.customerMobile = customerMobile;

  if (state.orderType === 'DELIVERY') {
    const deliveryChargeAmount = Math.max(state.deliveryChargeAmount, 0);
    const zoneName = state.deliveryZoneName.trim();
    if (state.deliveryZoneId.trim()) {
      payload.deliveryZoneId = state.deliveryZoneId.trim();
    }
    if (zoneName) {
      payload.deliveryZoneName = zoneName;
      // Backend address field carries the selected zone name.
      payload.deliveryAddress = zoneName;
    }
    payload.deliveryChargeAmount = toMoney(deliveryChargeAmount);
    payload.includeDeliveryChargeInSale = Boolean(
      state.includeDeliveryChargeInSale,
    );
  } else {
    const deliveryAddress = state.deliveryAddress.trim();
    if (deliveryAddress) payload.deliveryAddress = deliveryAddress;
  }

  // Backend create-sale DTO forbids lifecycle fields (e.g. orderStatus); omit them here.
  delete payload.status;
  delete payload.orderStatus;
  delete payload.order_status;

  const activeOrder = state.activeOrders.find(
    (order) => order.id === state.activeOrderId,
  );
  if (activeOrder?.publicOrderId) {
    payload.publicOrderId = activeOrder.publicOrderId;
  }

  return payload;
};

export const buildClearedOrderPayload = (
  state: POSState,
  derived: POSDerived,
  options: { backendOrderId?: string; cashierName: string },
): Record<string, unknown> => {
  const toMoney = (value: number) =>
    Math.round((value + Number.EPSILON) * 100) / 100;
  const backendOrderId = options.backendOrderId?.trim() || '';
  const isServerOrder =
    Boolean(backendOrderId) && !backendOrderId.startsWith('local-');
  const waiter = state.waiters.find(
    (option) => option.id === state.selectedWaiterId,
  );
  const activeDraft =
    state.activeOrders.find((order) => order.id === state.activeOrderId) ??
    null;

  return {
    ...(isServerOrder ? { orderId: backendOrderId } : {}),
    invoiceId: activeDraft?.invoiceId || undefined,
    saleType: ORDER_TYPE_TO_API[state.orderType],
    tableId: state.selectedTable || undefined,
    tableName: derived.selectedTableName || undefined,
    waiterUserId: state.selectedWaiterId || undefined,
    waiterName: waiter?.name || undefined,
    customerId: state.selectedCustomer?.id || undefined,
    customerName:
      state.selectedCustomer?.name || state.deliveryCustomerName || undefined,
    customerMobile:
      state.selectedCustomer?.mobileNumber ||
      state.deliveryCustomerMobile ||
      undefined,
    cashierName: options.cashierName,
    registerId: derived.resolvedRegisterId || undefined,
    totalAmount: toMoney(derived.total),
    remarks: state.discountReason || undefined,
    lines: state.orderItems.map((item) => ({
      menuItemName: item.name,
      variantName: item.variantName || undefined,
      quantity: item.quantity,
      unitPrice: toMoney(item.price),
      netAmount: toMoney(computeOrderItemNetTotal(item)),
      addonSummary:
        (item.addons ?? [])
          .map((addon) => addon.name)
          .filter(Boolean)
          .join(', ') || undefined,
    })),
  };
};
