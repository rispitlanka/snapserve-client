import type { ActiveDraftOrder, POSState } from './pos.types';

type POSAction =
  | { type: 'PATCH'; payload: Partial<POSState> }
  | { type: 'SET_ORDER_ITEMS'; payload: POSState['orderItems'] }
  | { type: 'SET_ACTIVE_ORDERS'; payload: POSState['activeOrders'] }
  | { type: 'SET_ACTIVE_ORDER_ID'; payload: string }
  | {
      type: 'UPDATE_PARKED_DRAFT';
      payload: {
        draftId: string;
        backendOrderId: string;
        orderItems: POSState['orderItems'];
        idempotencyKey?: string;
      };
    }
  | { type: 'SYNC_ACTIVE_DRAFT' }
  | { type: 'LOAD_DRAFT'; payload: ActiveDraftOrder };

const syncActiveDraft = (state: POSState): POSState => ({
  ...state,
  activeOrders: state.activeOrders.map((order) =>
    order.id === state.activeOrderId
      ? {
          ...order,
          orderType: state.orderType,
          selectedTable: state.selectedTable,
          selectedWaiterId: state.selectedWaiterId,
          selectedCustomer: state.selectedCustomer,
          deliveryCustomerName: state.deliveryCustomerName,
          deliveryCustomerMobile: state.deliveryCustomerMobile,
          deliveryAddress: state.deliveryAddress,
          deliveryZoneId: state.deliveryZoneId,
          deliveryZoneName: state.deliveryZoneName,
          deliveryChargeAmount: state.deliveryChargeAmount,
          includeDeliveryChargeInSale: state.includeDeliveryChargeInSale,
          orderItems: state.orderItems,
          discountType: state.discountType,
          discountPercent: state.discountPercent,
          discountFixedAmount: state.discountFixedAmount,
          discountInput: state.discountInput,
          discountReason: state.discountReason,
          extraCharges: state.extraCharges,
          serviceChargeEnabled: state.serviceChargeEnabled,
          serviceChargeType: state.serviceChargeType,
          serviceChargeValue: state.serviceChargeValue,
        }
      : order,
  ),
});

export const posReducer = (state: POSState, action: POSAction): POSState => {
  switch (action.type) {
    case 'PATCH':
      return { ...state, ...action.payload };
    case 'SET_ORDER_ITEMS':
      return { ...state, orderItems: action.payload };
    case 'SET_ACTIVE_ORDERS':
      return { ...state, activeOrders: action.payload };
    case 'SET_ACTIVE_ORDER_ID':
      return { ...state, activeOrderId: action.payload };
    case 'UPDATE_PARKED_DRAFT':
      return {
        ...state,
        activeOrders: state.activeOrders.map((order) =>
          order.id === action.payload.draftId
            ? {
                ...order,
                backendOrderId: action.payload.backendOrderId,
                orderItems: action.payload.orderItems,
                ...(action.payload.idempotencyKey
                  ? { idempotencyKey: action.payload.idempotencyKey }
                  : {}),
              }
            : order,
        ),
      };
    case 'SYNC_ACTIVE_DRAFT':
      return syncActiveDraft(state);
    case 'LOAD_DRAFT':
      return {
        ...state,
        orderType: action.payload.orderType,
        selectedTable: action.payload.selectedTable,
        selectedWaiterId: action.payload.selectedWaiterId,
        selectedCustomer: action.payload.selectedCustomer,
        deliveryCustomerName: action.payload.deliveryCustomerName,
        deliveryCustomerMobile: action.payload.deliveryCustomerMobile,
        deliveryAddress: action.payload.deliveryAddress,
        deliveryZoneId: action.payload.deliveryZoneId ?? '',
        deliveryZoneName: action.payload.deliveryZoneName ?? '',
        deliveryChargeAmount: action.payload.deliveryChargeAmount ?? 0,
        includeDeliveryChargeInSale:
          action.payload.includeDeliveryChargeInSale ?? true,
        orderItems: action.payload.orderItems,
        discountType: action.payload.discountType,
        discountPercent: action.payload.discountPercent,
        discountFixedAmount: action.payload.discountFixedAmount,
        discountInput: action.payload.discountInput,
        discountReason: action.payload.discountReason,
        extraCharges: action.payload.extraCharges ?? [],
        serviceChargeEnabled:
          action.payload.serviceChargeEnabled ?? state.serviceChargeEnabled,
        serviceChargeType:
          action.payload.serviceChargeType ?? state.serviceChargeType,
        serviceChargeValue:
          action.payload.serviceChargeValue ?? state.serviceChargeValue,
      };
    default:
      return state;
  }
};

export type POSDispatch = (action: POSAction) => void;
