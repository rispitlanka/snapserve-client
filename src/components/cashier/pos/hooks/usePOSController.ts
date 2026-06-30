import { useSidebar } from '@/context/SidebarContext';
import { getAuthSession, saveAuthSession, selectRegister } from '@/lib/auth';
import { createCustomer } from '@/lib/customers';
import { formatPaymentMethodCode } from '@/lib/format';
import {
  consumePublicOrderPosImport,
  type PublicOrderPosImport,
} from '@/lib/public-orders';
import { applyRegisterSelection } from '@/lib/print';
import { openPrintWindow } from '@/lib/print/openPrintWindow';
import {
  hasKotEligibleItems,
  mapApiOrderLineToCart,
} from '@/lib/print/order-line';
import {
  clearKotPrintedRecord,
  getKotPrintPlan,
  migrateKotPrintedRecord,
  saveKotPrintedRecord,
} from '../domain/kot-print-storage';
import { PrintOrderApiError } from '@/lib/print/print-order-api';
import { printOrderKOT } from '@/lib/print/print-order-api';
import {
  getOpenOrderByTable,
  fetchCurrentAccountOrders,
  fetchOrderById,
} from '@/lib/sales/api';
import {
  ensureDraftOrder,
  finalizeSaleOrder,
  markLinesKotPrinted,
} from '../domain/ensure-draft-order';
import { isKotLocalPrintFallbackError } from '@/lib/sales/api-errors';
import {
  clearPosBillPrintCache,
  clearPosKotPrintCache,
  clearPosPrintCache,
  renderPosBillHtml,
  renderPosKotHtmlClient,
} from '../domain/pos.print';
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import toast from 'react-hot-toast';
import {
  getAddonsUnitTotal,
  getAutoSelectedVariant,
  getVariantById,
  requiresItemConfigurationModal,
  resolveSelectedAddons,
} from '../domain/item-configuration';
import {
  addItemConfigurationsToOrder,
  addItemToOrder,
  applyItemDiscounts,
  createFreshDraft,
  updateOrderItemDetails,
  updateOrderQty,
} from '../domain/pos.actions';
import { resolvePosCustomerByMobile } from '../domain/resolve-pos-customer';
import type { ItemConfigurationSubmit } from '../domain/item-configuration';
import {
  getSessionUserId,
  normalizePosCustomers,
} from '../domain/pos.normalizers';
import { posReducer } from '../state/pos.reducer';
import {
  computeOrderItemNetTotal,
  derivePOSState,
} from '../state/pos.selectors';
import {
  createIdempotencyKey,
  initialPOSState,
  orderTypeLabel,
  tableStatusClass,
  type ActiveDraftOrder,
  type DiscountType,
  PAYMENT_METHOD_TO_API,
  type PaymentMethod,
  type POSState,
  type SplitPaymentLine,
} from '../state/pos.types';
import type { MenuItem, OrderItem } from '../types';
import { usePOSBootstrapData } from './usePOSBootstrapData';

const asRecord = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
};

const getStringFromKeys = (
  record: Record<string, unknown>,
  keys: string[],
): string => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
};

const getNumberFromKeys = (
  record: Record<string, unknown>,
  keys: string[],
): number => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return 0;
};

const ORDER_ID_KEYS = [
  'id',
  'saleOrderId',
  'sale_order_id',
  'orderId',
  'order_id',
  'invoiceId',
  'invoice_id',
];

const getOrderIdFromRecord = (record: Record<string, unknown>): string =>
  getStringFromKeys(record, ORDER_ID_KEYS);

const getTableIdFromOrder = (order: Record<string, unknown>): string => {
  const tableNode = asRecord(order.table);
  return (
    getStringFromKeys(order, ['tableId', 'table_id']) ||
    getStringFromKeys(tableNode ?? {}, ['id', 'tableId', 'table_id'])
  );
};

const resolveDraftOrderType = (
  order: Record<string, unknown>,
): 'DINEIN' | 'TAKEAWAY' | 'DELIVERY' => {
  const raw = getStringFromKeys(order, [
    'saleType',
    'orderType',
    'type',
  ]).toUpperCase();
  if (raw.includes('DINE')) return 'DINEIN';
  if (raw.includes('DELIVERY') || raw.includes('ONLINE')) return 'DELIVERY';
  return 'TAKEAWAY';
};

const getOrderRecordRoots = (
  order: Record<string, unknown>,
): Record<string, unknown>[] =>
  [
    order,
    asRecord(order.order),
    asRecord(order.data),
    asRecord(asRecord(order.data)?.order),
  ].filter((node): node is Record<string, unknown> => Boolean(node));

const getOrderLineRecords = (
  order: Record<string, unknown>,
): Record<string, unknown>[] => {
  for (const root of getOrderRecordRoots(order)) {
    for (const key of [
      'orderLines',
      'lines',
      'orderLineItems',
      'lineItems',
      'items',
    ]) {
      const candidate = root[key];
      if (!Array.isArray(candidate)) continue;
      const lines: Record<string, unknown>[] = [];
      for (const row of candidate) {
        const parsed = asRecord(row);
        if (parsed) lines.push(parsed);
      }
      if (lines.length > 0) return lines;
    }
  }
  return [];
};

const resolveOrderExtraChargesFromRecord = (
  order: Record<string, unknown>,
): Array<{ reason: string; amount: number }> => {
  for (const root of getOrderRecordRoots(order)) {
    const candidate = root.extraCharges ?? root.extra_charges;
    if (!Array.isArray(candidate)) continue;
    const extraCharges: Array<{ reason: string; amount: number }> = [];
    for (const ec of candidate) {
      const rec = asRecord(ec);
      if (!rec) continue;
      const amount = getNumberFromKeys(rec, ['amount', 'value']);
      if (amount <= 0) continue;
      extraCharges.push({
        reason:
          getStringFromKeys(rec, ['reason', 'name', 'description']) ||
          'Extra Charge',
        amount,
      });
    }
    if (extraCharges.length > 0) return extraCharges;
  }
  return [];
};

const resolveOrderBillDiscountFromRecord = (
  order: Record<string, unknown>,
): {
  discountType: DiscountType;
  discountPercent: number;
  discountFixedAmount: number;
  discountInput: string;
  discountReason: string;
} => {
  let billDiscount: Record<string, unknown> | null = null;
  for (const root of getOrderRecordRoots(order)) {
    const candidate =
      asRecord(root.billDiscount) ?? asRecord(root.bill_discount);
    if (candidate) {
      billDiscount = candidate;
      break;
    }
  }

  const rawDiscountType = getStringFromKeys(billDiscount ?? order, [
    'type',
    'discountType',
  ]).toUpperCase();
  const rawDiscountValue = billDiscount
    ? getNumberFromKeys(billDiscount, ['value', 'amount'])
    : getNumberFromKeys(order, [
        'billDiscountValue',
        'bill_discount',
        'discount',
        'discountAmount',
      ]);
  const discountType: DiscountType = rawDiscountType.includes('AMOUNT')
    ? 'AMOUNT'
    : 'PERCENT';
  const discountPercent =
    discountType === 'PERCENT'
      ? Math.min(Math.max(rawDiscountValue, 0), 100)
      : 0;
  const discountFixedAmount =
    discountType === 'AMOUNT' ? Math.max(rawDiscountValue, 0) : 0;
  const discountInput = rawDiscountValue > 0 ? String(rawDiscountValue) : '';
  const discountReason = getStringFromKeys(billDiscount ?? order, [
    'reason',
    'discountReason',
  ]);

  return {
    discountType,
    discountPercent,
    discountFixedAmount,
    discountInput,
    discountReason,
  };
};

const resolveOrderCustomerFieldsFromRecord = (
  order: Record<string, unknown>,
): {
  customerId: string;
  customerName: string;
  customerMobile: string;
  deliveryAddress: string;
} => {
  const customerRecord = asRecord(order.customer);
  return {
    customerId:
      getStringFromKeys(order, ['customerId', 'customer_id']) ||
      getStringFromKeys(customerRecord ?? {}, [
        'id',
        'customerId',
        'customer_id',
      ]),
    customerName:
      getStringFromKeys(order, ['customerName', 'customer_name']) ||
      getStringFromKeys(customerRecord ?? {}, [
        'name',
        'fullName',
        'customerName',
      ]),
    customerMobile:
      getStringFromKeys(order, [
        'customerMobile',
        'customer_mobile',
        'mobileNumber',
        'mobile_number',
      ]) ||
      getStringFromKeys(customerRecord ?? {}, [
        'mobileNumber',
        'mobile_number',
        'phone',
      ]),
    deliveryAddress: getStringFromKeys(order, [
      'deliveryAddress',
      'delivery_address',
      'address',
    ]),
  };
};

const pickNumberFromOrderRoots = (
  order: Record<string, unknown>,
  keys: string[],
): number => {
  for (const root of getOrderRecordRoots(order)) {
    const value = getNumberFromKeys(root, keys);
    if (value > 0) return value;
  }
  return 0;
};

const resolveOrderNetAmountFromRecord = (
  order: Record<string, unknown>,
  args: {
    lineSubtotal: number;
    discountType: DiscountType;
    discountPercent: number;
    discountFixedAmount: number;
    extraChargesSum: number;
  },
): number => {
  const roundMoney = (value: number) =>
    Math.round((value + Number.EPSILON) * 100) / 100;
  const billTotal = pickNumberFromOrderRoots(order, [
    'billTotal',
    'subtotal',
    'bill_total',
  ]);
  const vatAmount = pickNumberFromOrderRoots(order, [
    'vatAmount',
    'vat_amount',
    'vat',
    'tax',
  ]);
  const serviceChargeAmount = pickNumberFromOrderRoots(order, [
    'serviceChargeAmount',
    'service_charge_amount',
    'serviceCharge',
    'service_charge',
  ]);
  const explicitNet =
    pickNumberFromOrderRoots(order, ['netAmount', 'net_amount']) ||
    pickNumberFromOrderRoots(order, [
      'totalAmount',
      'total_amount',
      'grandTotal',
      'grand_total',
    ]);

  const base = billTotal > 0 ? billTotal : args.lineSubtotal;
  const discountAmount =
    args.discountType === 'AMOUNT'
      ? Math.min(Math.max(args.discountFixedAmount, 0), base)
      : (base * args.discountPercent) / 100;
  const computedNet = roundMoney(
    Math.max(
      0,
      base -
        discountAmount +
        vatAmount +
        serviceChargeAmount +
        args.extraChargesSum,
    ),
  );

  if (explicitNet > 0) {
    const looksLikeSubtotalOnly =
      Math.abs(explicitNet - base) < 0.02 && computedNet > explicitNet + 0.02;
    if (looksLikeSubtotalOnly) return computedNet;
    if (explicitNet >= computedNet - 0.02) return explicitNet;
  }

  return computedNet > 0 ? computedNet : explicitNet;
};

const snapshotActiveDraftOrder = (
  order: ActiveDraftOrder,
  state: POSState,
  netTotal: number,
): ActiveDraftOrder => ({
  ...order,
  orderType: state.orderType,
  selectedTable: state.selectedTable,
  selectedWaiterId: state.selectedWaiterId,
  selectedCustomer: state.selectedCustomer,
  deliveryCustomerName: state.deliveryCustomerName,
  deliveryCustomerMobile: state.deliveryCustomerMobile,
  deliveryAddress: state.deliveryAddress,
  orderItems: state.orderItems,
  discountType: state.discountType,
  discountPercent: state.discountPercent,
  discountFixedAmount: state.discountFixedAmount,
  discountInput: state.discountInput,
  discountReason: state.discountReason,
  extraCharges: state.extraCharges,
  netAmount: netTotal,
});

const toRestoredOrderItems = (order: Record<string, unknown>): OrderItem[] => {
  const lineRows = getOrderLineRecords(order);
  return lineRows
    .map((row, index) => {
      const quantity = Math.max(
        1,
        Math.floor(getNumberFromKeys(row, ['quantity', 'qty']) || 1),
      );
      const lineNetAmount = getNumberFromKeys(row, [
        'netAmount',
        'net_amount',
        'total',
        'totalAmount',
        'amount',
      ]);
      const unitPriceCandidate = getNumberFromKeys(row, [
        'price',
        'unitPrice',
        'unit_price',
        'sellingPrice',
        'rate',
      ]);
      const unitPrice =
        unitPriceCandidate > 0
          ? unitPriceCandidate
          : lineNetAmount > 0
            ? lineNetAmount / quantity
            : 0;
      const lineDiscount = getNumberFromKeys(row, [
        'discount',
        'discountAmount',
        'discount_amount',
      ]);
      const addonsRaw = row.addons;
      const addons = Array.isArray(addonsRaw)
        ? addonsRaw
            .map((addon) => {
              const addonRecord = asRecord(addon);
              if (!addonRecord) return null;
              const addonId = getStringFromKeys(addonRecord, [
                'addonId',
                'id',
                'itemId',
                'menuItemId',
              ]);
              if (!addonId) return null;
              return {
                id: addonId,
                name:
                  getStringFromKeys(addonRecord, [
                    'name',
                    'itemName',
                    'addonName',
                  ]) || 'Addon',
                price: getNumberFromKeys(addonRecord, [
                  'price',
                  'unitPrice',
                  'amount',
                ]),
              };
            })
            .filter(
              (addon): addon is { id: string; name: string; price: number } =>
                Boolean(addon),
            )
        : [];

      const apiLine = mapApiOrderLineToCart(row);
      const lineId =
        apiLine.id ||
        getStringFromKeys(row, [
          'orderLineId',
          'order_line_id',
          'lineId',
          'line_id',
          'id',
        ]) ||
        `restored-line-${index + 1}`;
      const menuItemId =
        apiLine.menuItemId ||
        getStringFromKeys(row, [
          'menuItemId',
          'menu_item_id',
          'itemId',
          'item_id',
          'id',
        ]) ||
        lineId;
      const name =
        getStringFromKeys(row, [
          'menuItemName',
          'itemName',
          'name',
          'productName',
          'title',
        ]) || `Item ${index + 1}`;

      return {
        id: menuItemId,
        menuItemId,
        lineId,
        serverOrderLineId: apiLine.id || undefined,
        kotPrinted: apiLine.kotPrinted,
        kotEnabled: apiLine.kotEnabled,
        name,
        category: 'General',
        price: Math.max(0, unitPrice),
        quantity,
        variantId: getStringFromKeys(row, ['variantId', 'variant_id']),
        variantName: getStringFromKeys(row, ['variantName', 'variant_name']),
        addons,
        itemDiscountType: lineDiscount > 0 ? 'AMOUNT' : 'PERCENT',
        itemDiscountPercent: 0,
        itemDiscountAmount: Math.max(0, lineDiscount),
      } as OrderItem;
    })
    .filter((item) => item.quantity > 0);
};

const ORDER_LABEL_PREFIX = 'Order ';

const parseOrderLabelNumber = (label: string): number => {
  const match = label.trim().match(/^order\s+(\d+)$/i);
  if (!match) return 0;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

const getNextOrderLabel = (orders: ActiveDraftOrder[]): string => {
  const maxOrderNumber = orders.reduce((max, order) => {
    const current = parseOrderLabelNumber(order.label);
    return current > max ? current : max;
  }, 0);
  return `${ORDER_LABEL_PREFIX}${maxOrderNumber + 1}`;
};

const normalizeOrderLabels = (
  orders: ActiveDraftOrder[],
): ActiveDraftOrder[] => {
  const used = new Set<string>();
  const seenNumericLabelCount = new Map<number, number>();
  let maxNumericLabel = 0;

  for (const order of orders) {
    const number = parseOrderLabelNumber(order.label);
    if (number > 0) {
      maxNumericLabel = Math.max(maxNumericLabel, number);
      seenNumericLabelCount.set(
        number,
        (seenNumericLabelCount.get(number) ?? 0) + 1,
      );
    }
  }

  let cursor = Math.max(maxNumericLabel + 1, 1);

  return orders.map((order) => {
    const originalLabel = order.label.trim();
    const number = parseOrderLabelNumber(originalLabel);
    const isDuplicateNumber =
      number > 0 && (seenNumericLabelCount.get(number) ?? 0) > 1;
    const isTakenTextLabel =
      originalLabel.length > 0 && used.has(originalLabel.toLowerCase());

    let nextLabel = originalLabel;
    if (number > 0 && isDuplicateNumber) {
      nextLabel = '';
    }
    if (isTakenTextLabel) {
      nextLabel = '';
    }
    if (!nextLabel) {
      while (used.has(`${ORDER_LABEL_PREFIX}${cursor}`.toLowerCase())) {
        cursor += 1;
      }
      nextLabel = `${ORDER_LABEL_PREFIX}${cursor}`;
      cursor += 1;
    }

    used.add(nextLabel.toLowerCase());
    return nextLabel === order.label ? order : { ...order, label: nextLabel };
  });
};

const mapServerOrderToDraft = (
  order: Record<string, unknown>,
  tables: Array<{ id: string; name: string }>,
  customers: Array<{ id: string; name: string; mobileNumber: string }>,
): ActiveDraftOrder => {
  const orderId = getOrderIdFromRecord(order);
  const restoredTableId = getTableIdFromOrder(order);
  const restoredOrderType = resolveDraftOrderType(order);
  const restoredItems = toRestoredOrderItems(order);
  const restoredWaiterId = getStringFromKeys(order, [
    'waiterUserId',
    'waiter_user_id',
    'waiterId',
    'waiter_id',
  ]);
  const { customerId, customerName, customerMobile, deliveryAddress } =
    resolveOrderCustomerFieldsFromRecord(order);

  const selectedCustomer =
    customers.find((customer) =>
      customerId
        ? customer.id === customerId
        : customerMobile
          ? customer.mobileNumber.trim() === customerMobile
          : customerName
            ? customer.name.trim().toLowerCase() === customerName.toLowerCase()
            : false,
    ) ?? null;

  const {
    discountType,
    discountPercent,
    discountFixedAmount,
    discountInput,
    discountReason,
  } = resolveOrderBillDiscountFromRecord(order);
  const extraCharges = resolveOrderExtraChargesFromRecord(order);
  const extraChargesSum = extraCharges.reduce((sum, ec) => sum + ec.amount, 0);
  const lineSubtotal = restoredItems.reduce(
    (sum, item) => sum + computeOrderItemNetTotal(item),
    0,
  );
  const netAmount = resolveOrderNetAmountFromRecord(order, {
    lineSubtotal,
    discountType,
    discountPercent,
    discountFixedAmount,
    extraChargesSum,
  });

  let label = '';
  if (restoredOrderType === 'DINEIN' && restoredTableId) {
    const tableName =
      tables.find((t) => t.id === restoredTableId)?.name ?? restoredTableId;
    label = `Table ${tableName}`;
  } else {
    const invoiceId = getStringFromKeys(order, ['invoiceId', 'invoice_id']);
    label = invoiceId || `Order ${orderId.slice(-4)}`;
  }

  return {
    id: `draft-server-${orderId}`,
    backendOrderId: orderId,
    idempotencyKey:
      getStringFromKeys(order, ['idempotencyKey', 'idempotency_key']) ||
      createIdempotencyKey(),
    label,
    orderType: restoredOrderType,
    selectedTable: restoredTableId,
    selectedWaiterId: restoredWaiterId,
    selectedCustomer,
    deliveryCustomerName:
      customerName || (selectedCustomer ? selectedCustomer.name : ''),
    deliveryCustomerMobile:
      customerMobile || (selectedCustomer ? selectedCustomer.mobileNumber : ''),
    deliveryAddress: deliveryAddress || '',
    orderItems: restoredItems,
    discountType,
    discountPercent,
    discountFixedAmount,
    discountInput,
    discountReason,
    extraCharges,
    ...(netAmount > 0 ? { netAmount } : {}),
  };
};

const mergeServerOrders = (
  localOrders: ActiveDraftOrder[],
  serverOrders: ActiveDraftOrder[],
): ActiveDraftOrder[] => {
  const merged: ActiveDraftOrder[] = [];

  // Keep local-only drafts (empty working cart or unsynced in-progress orders).
  for (const local of localOrders) {
    if (!local.backendOrderId) {
      merged.push(local);
    }
  }

  // Add all server orders
  merged.push(...serverOrders);

  // If empty, add a default draft
  if (merged.length === 0) {
    merged.push(createFreshDraft('Order 1'));
  }

  return normalizeOrderLabels(merged);
};

const applyPublicOrderImport = async (
  pending: PublicOrderPosImport,
  currentState: POSState,
  accessToken: string,
  dispatch: (action: { type: 'PATCH'; payload: Partial<POSState> }) => void,
) => {
  let selectedCustomer: typeof currentState.selectedCustomer = null;
  let customers = currentState.customers;

  try {
    const resolved = await resolvePosCustomerByMobile(
      accessToken,
      currentState.customers,
      pending.customerName,
      pending.customerMobile,
    );
    selectedCustomer = resolved.selectedCustomer;
    customers = resolved.customers;
  } catch (error) {
    toast.error(
      error instanceof Error
        ? error.message
        : 'Failed to resolve customer for public order.',
    );
  }

  const importDraft: ActiveDraftOrder = {
    ...createFreshDraft(pending.label),
    orderType: pending.orderType,
    selectedCustomer,
    deliveryCustomerName: pending.customerName,
    deliveryCustomerMobile: pending.customerMobile,
    deliveryAddress: pending.deliveryAddress,
    orderItems: pending.orderItems,
    discountReason: pending.remarks ? `Public order: ${pending.remarks}` : '',
    publicOrderId: pending.publicOrderId,
  };

  const currentActive =
    currentState.activeOrders.find(
      (order) => order.id === currentState.activeOrderId,
    ) ?? null;
  const canReplaceCurrent =
    Boolean(currentActive) &&
    !currentActive?.backendOrderId?.trim() &&
    (currentActive?.orderItems.length ?? 0) === 0;

  let nextActiveOrders: ActiveDraftOrder[];
  let nextActiveOrderId: string;

  if (canReplaceCurrent && currentActive) {
    importDraft.id = currentActive.id;
    importDraft.idempotencyKey = currentActive.idempotencyKey;
    nextActiveOrders = currentState.activeOrders.map((order) =>
      order.id === currentActive.id ? importDraft : order,
    );
    nextActiveOrderId = currentActive.id;
  } else {
    importDraft.label = getNextOrderLabel(currentState.activeOrders);
    nextActiveOrders = normalizeOrderLabels([
      ...currentState.activeOrders,
      importDraft,
    ]);
    nextActiveOrderId = importDraft.id;
  }

  dispatch({
    type: 'PATCH',
    payload: {
      activeOrders: nextActiveOrders,
      activeOrderId: nextActiveOrderId,
      customers,
      orderType: importDraft.orderType,
      selectedTable: '',
      selectedWaiterId: '',
      selectedCustomer: importDraft.selectedCustomer,
      deliveryCustomerName: importDraft.deliveryCustomerName,
      deliveryCustomerMobile: importDraft.deliveryCustomerMobile,
      deliveryAddress: importDraft.deliveryAddress,
      orderItems: importDraft.orderItems,
      discountReason: importDraft.discountReason,
      discountType: 'PERCENT',
      discountPercent: 0,
      discountFixedAmount: 0,
      discountInput: '',
      finalizeState: 'DRAFT',
    },
  });

  toast.success('Public order loaded into POS.');
};

export const usePOSController = () => {
  const sidebar = useSidebar();
  const { closeMobileSidebar, toggleMobileSidebar } = sidebar;
  const [state, dispatch] = useReducer(posReducer, initialPOSState);
  const [isCreatingCustomer, setIsCreatingCustomer] = useState(false);
  const [isPrintingReceipt, setIsPrintingReceipt] = useState(false);

  const resolveCashierName = useCallback(
    (session: ReturnType<typeof getAuthSession>) => {
      if (!session) return 'Cashier';
      return (
        getStringFromKeys(session.user as Record<string, unknown>, [
          'name',
          'fullName',
          'displayName',
          'email',
        ]) || 'Cashier'
      );
    },
    [],
  );

  const kotPreviewPendingRef = useRef<{
    backendOrderId: string;
    lineIds: string[];
    workingItems: OrderItem[];
    nextPrintedItems: Record<string, number>;
    serverSyncSkipped?: boolean;
  } | null>(null);

  const billPreviewPendingRef = useRef<{
    backendOrderId: string;
    workingItems: OrderItem[];
  } | null>(null);

  const openReceiptPreview = useCallback(
    (kind: 'bill' | 'kot', html: string) => {
      dispatch({
        type: 'PATCH',
        payload: {
          receiptPreviewKind: kind,
          receiptPreviewHtml: html,
          isReceiptPreviewModalOpen: true,
        },
      });
    },
    [],
  );
  const didFetchOpenOrdersRef = useRef(false);
  /** Set synchronously when order is created so pay() cannot miss `backendOrderId` before React re-renders. */
  const currentOrderIdRef = useRef('');
  usePOSBootstrapData(dispatch);

  useEffect(() => {
    return () => {
      closeMobileSidebar();
    };
  }, [closeMobileSidebar]);

  const derived = useMemo(() => derivePOSState(state), [state]);

  useEffect(() => {
    const active = state.activeOrders.find(
      (order) => order.id === state.activeOrderId,
    );
    currentOrderIdRef.current = active?.backendOrderId?.trim() ?? '';
  }, [state.activeOrders, state.activeOrderId]);

  useEffect(() => {
    if (!state.isHydrated) return;
    if (didFetchOpenOrdersRef.current) return;
    if (state.isTablesLoading || state.isCustomersLoading) return;

    const session = getAuthSession();
    if (!session?.accessToken) return;

    didFetchOpenOrdersRef.current = true;

    const pendingImport = consumePublicOrderPosImport();
    if (pendingImport) {
      void applyPublicOrderImport(
        pendingImport,
        state,
        session.accessToken,
        dispatch,
      );
      return;
    }

    const loadServerOpenOrders = async () => {
      try {
        const orders = await fetchCurrentAccountOrders(session.accessToken, {
          pending: true,
        });

        if (orders.length === 0) return;

        const mappedDrafts = orders.map((order) =>
          mapServerOrderToDraft(order, state.tables, state.customers),
        );

        const nextActiveOrders = mergeServerOrders(
          state.activeOrders,
          mappedDrafts,
        );

        const findEmptyWorkingDraft = (orders: ActiveDraftOrder[]) =>
          orders.find(
            (order) =>
              order.orderItems.length === 0 && !order.backendOrderId?.trim(),
          );

        let ordersWithWorkingDraft = nextActiveOrders;
        let emptyDraft = findEmptyWorkingDraft(ordersWithWorkingDraft);
        if (!emptyDraft) {
          emptyDraft = createFreshDraft(
            getNextOrderLabel(ordersWithWorkingDraft),
          );
          ordersWithWorkingDraft = [...ordersWithWorkingDraft, emptyDraft];
        }

        const currentActiveOrder = state.activeOrders.find(
          (o) => o.id === state.activeOrderId,
        );
        const keepCurrentEmptyDraft =
          currentActiveOrder &&
          ordersWithWorkingDraft.some((o) => o.id === state.activeOrderId) &&
          currentActiveOrder.orderItems.length === 0 &&
          !currentActiveOrder.backendOrderId?.trim();

        const nextActiveOrderId = keepCurrentEmptyDraft
          ? state.activeOrderId
          : emptyDraft.id;

        const activeDraft =
          ordersWithWorkingDraft.find((o) => o.id === nextActiveOrderId) ??
          emptyDraft;

        dispatch({
          type: 'PATCH',
          payload: {
            activeOrders: ordersWithWorkingDraft,
            activeOrderId: nextActiveOrderId,
            orderType: activeDraft.orderType,
            selectedTable: activeDraft.selectedTable,
            selectedWaiterId: activeDraft.selectedWaiterId,
            selectedCustomer: activeDraft.selectedCustomer,
            deliveryCustomerName: activeDraft.deliveryCustomerName,
            deliveryCustomerMobile: activeDraft.deliveryCustomerMobile,
            deliveryAddress: activeDraft.deliveryAddress,
            orderItems: activeDraft.orderItems,
            discountType: activeDraft.discountType,
            discountPercent: activeDraft.discountPercent,
            discountFixedAmount: activeDraft.discountFixedAmount,
            discountInput: activeDraft.discountInput,
            discountReason: activeDraft.discountReason,
            extraCharges: activeDraft.extraCharges ?? [],
            finalizeState: 'DRAFT',
          },
        });
      } catch (error) {
        console.error('Failed to load open orders from server:', error);
      }
    };

    void loadServerOpenOrders();
    // Bootstrap runs once after hydration; `state` is read at execution time via didFetchOpenOrdersRef guard.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional single-run bootstrap snapshot
  }, [
    state.isHydrated,
    state.isTablesLoading,
    state.isCustomersLoading,
    state.tables,
    state.customers,
    state.activeOrders,
    state.activeOrderId,
  ]);

  const restoreOpenOrderForTable = useCallback(
    async (
      accessToken: string,
      tableId: string,
      options?: { quiet?: boolean },
    ): Promise<string> => {
      const normalizedTableId = tableId.trim();
      if (!normalizedTableId) return '';

      const localDraftForTable = state.activeOrders.find(
        (order) =>
          order.orderType === 'DINEIN' &&
          order.selectedTable === normalizedTableId &&
          order.backendOrderId?.trim(),
      );
      if (localDraftForTable?.backendOrderId?.trim()) {
        currentOrderIdRef.current = localDraftForTable.backendOrderId.trim();
        return currentOrderIdRef.current;
      }

      const openOrder = await getOpenOrderByTable(
        accessToken,
        normalizedTableId,
      );
      if (!openOrder) return '';

      const orderId = getOrderIdFromRecord(openOrder);
      if (!orderId) return '';

      const restoredTableId =
        getTableIdFromOrder(openOrder) || normalizedTableId;
      const restoredOrderType = resolveDraftOrderType(openOrder);
      const restoredItems = toRestoredOrderItems(openOrder);
      const restoredWaiterId = getStringFromKeys(openOrder, [
        'waiterUserId',
        'waiter_user_id',
        'waiterId',
        'waiter_id',
      ]);
      const customerId = getStringFromKeys(openOrder, [
        'customerId',
        'customer_id',
      ]);
      const customerName = getStringFromKeys(openOrder, [
        'customerName',
        'customer_name',
      ]);
      const customerMobile = getStringFromKeys(openOrder, [
        'customerMobile',
        'customer_mobile',
        'mobileNumber',
        'mobile_number',
      ]);
      const deliveryAddress = getStringFromKeys(openOrder, [
        'deliveryAddress',
        'delivery_address',
        'address',
      ]);
      const selectedCustomer =
        state.customers.find((customer) =>
          customerId
            ? customer.id === customerId
            : customerMobile
              ? customer.mobileNumber.trim() === customerMobile
              : customerName
                ? customer.name.trim().toLowerCase() ===
                  customerName.toLowerCase()
                : false,
        ) ?? null;

      const billDiscount = asRecord(openOrder.billDiscount);
      const rawDiscountType = getStringFromKeys(billDiscount ?? {}, [
        'type',
      ]).toUpperCase();
      const rawDiscountValue = getNumberFromKeys(billDiscount ?? {}, ['value']);
      const discountType: DiscountType = rawDiscountType.includes('AMOUNT')
        ? 'AMOUNT'
        : 'PERCENT';
      const discountPercent =
        discountType === 'PERCENT'
          ? Math.min(Math.max(rawDiscountValue, 0), 100)
          : 0;
      const discountFixedAmount =
        discountType === 'AMOUNT' ? Math.max(rawDiscountValue, 0) : 0;
      const discountInput =
        rawDiscountValue > 0 ? String(rawDiscountValue) : '';

      const tableName =
        state.tables.find((table) => table.id === restoredTableId)?.name ??
        restoredTableId;
      const draftLabel = `Table ${tableName}`;
      const activeDraft =
        state.activeOrders.find((order) => order.id === state.activeOrderId) ??
        null;
      const existingDraftForTable = state.activeOrders.find(
        (order) =>
          order.orderType === 'DINEIN' &&
          order.selectedTable === restoredTableId,
      );
      const canReuseActiveDraft = Boolean(
        activeDraft &&
        activeDraft.orderItems.length === 0 &&
        !activeDraft.backendOrderId?.trim(),
      );

      const baseDraft =
        existingDraftForTable ??
        (canReuseActiveDraft && activeDraft
          ? activeDraft
          : createFreshDraft(draftLabel));
      const restoredDraft: ActiveDraftOrder = {
        ...baseDraft,
        label: baseDraft.label || draftLabel,
        backendOrderId: orderId,
        orderType: restoredOrderType,
        selectedTable: restoredTableId,
        selectedWaiterId: restoredWaiterId || baseDraft.selectedWaiterId,
        selectedCustomer,
        deliveryCustomerName: customerName,
        deliveryCustomerMobile: customerMobile,
        deliveryAddress,
        orderItems:
          restoredItems.length > 0 ? restoredItems : baseDraft.orderItems,
        discountType,
        discountPercent,
        discountFixedAmount,
        discountInput,
      };

      const nextActiveOrders = (() => {
        if (existingDraftForTable) {
          return state.activeOrders.map((order) =>
            order.id === existingDraftForTable.id ? restoredDraft : order,
          );
        }
        if (canReuseActiveDraft && activeDraft) {
          return state.activeOrders.map((order) =>
            order.id === activeDraft.id ? restoredDraft : order,
          );
        }
        return [...state.activeOrders, restoredDraft];
      })();

      currentOrderIdRef.current = orderId;
      dispatch({
        type: 'PATCH',
        payload: {
          activeOrders: nextActiveOrders,
          activeOrderId: restoredDraft.id,
          orderType: restoredDraft.orderType,
          selectedTable: restoredDraft.selectedTable,
          selectedWaiterId: restoredDraft.selectedWaiterId,
          selectedCustomer: restoredDraft.selectedCustomer,
          deliveryCustomerName: restoredDraft.deliveryCustomerName,
          deliveryCustomerMobile: restoredDraft.deliveryCustomerMobile,
          deliveryAddress: restoredDraft.deliveryAddress,
          orderItems: restoredDraft.orderItems,
          discountType: restoredDraft.discountType,
          discountPercent: restoredDraft.discountPercent,
          discountFixedAmount: restoredDraft.discountFixedAmount,
          discountInput: restoredDraft.discountInput,
          finalizeState: 'DRAFT',
        },
      });

      if (!options?.quiet) {
        toast.success(`Restored open bill for ${tableName}.`);
      }
      return orderId;
    },
    [state.activeOrderId, state.activeOrders, state.customers, state.tables],
  );

  const linkActiveDraftToBackendOrder = (
    orderId: string,
    items: OrderItem[],
    idempotencyKey?: string,
  ) => {
    const normalizedId = orderId.trim();
    if (!normalizedId) return;

    const priorId =
      state.activeOrders
        .find((order) => order.id === state.activeOrderId)
        ?.backendOrderId?.trim() ||
      currentOrderIdRef.current.trim() ||
      '';
    if (priorId && priorId !== normalizedId) {
      migrateKotPrintedRecord(priorId, normalizedId);
    }

    currentOrderIdRef.current = normalizedId;
    dispatch({ type: 'SET_ORDER_ITEMS', payload: items });
    dispatch({
      type: 'SET_ACTIVE_ORDERS',
      payload: state.activeOrders.map((order) =>
        order.id === state.activeOrderId
          ? {
              ...order,
              backendOrderId: normalizedId,
              orderItems: items,
              ...(idempotencyKey ? { idempotencyKey } : {}),
            }
          : order,
      ),
    });
  };

  const submitAndClearActiveOrder = (
    customItems?: OrderItem[],
    customBackendOrderId?: string,
  ) => {
    const session = getAuthSession();
    const submittedDraftId = state.activeOrderId;
    const submittedOrderItems = customItems ?? state.orderItems;
    const submittedOrderType = state.orderType;
    const submittedTable = state.selectedTable;
    const submittedWaiterId = state.selectedWaiterId;
    const submittedCustomer = state.selectedCustomer;
    const submittedDeliveryCustomerName = state.deliveryCustomerName;
    const submittedDeliveryCustomerMobile = state.deliveryCustomerMobile;
    const submittedDeliveryAddress = state.deliveryAddress;
    const submittedDiscountType = state.discountType;
    const submittedDiscountPercent = state.discountPercent;
    const submittedDiscountFixedAmount = state.discountFixedAmount;
    const submittedDiscountInput = state.discountInput;

    const submittingDraft =
      state.activeOrders.find((order) => order.id === state.activeOrderId) ??
      null;
    const resolvedBackendOrderId =
      customBackendOrderId?.trim() ||
      submittingDraft?.backendOrderId?.trim() ||
      currentOrderIdRef.current.trim() ||
      undefined;

    const currentOrderLabel = derived.activeOrder?.label?.trim() ?? '';
    const normalizedCurrentLabel = currentOrderLabel.toLowerCase();
    const hasDuplicateCurrentLabel = state.activeOrders.some(
      (order) =>
        order.id !== state.activeOrderId &&
        order.label.trim().toLowerCase() === normalizedCurrentLabel,
    );
    const label =
      state.orderType === 'DINEIN' && derived.selectedTableName
        ? `Table ${derived.selectedTableName}`
        : parseOrderLabelNumber(currentOrderLabel) > 0 &&
            !hasDuplicateCurrentLabel
          ? currentOrderLabel
          : getNextOrderLabel(state.activeOrders);

    const updatedOrders = state.activeOrders.map((order) =>
      order.id === state.activeOrderId
        ? {
            ...order,
            label,
            ...(resolvedBackendOrderId
              ? { backendOrderId: resolvedBackendOrderId }
              : {}),
            orderType: state.orderType,
            selectedTable: state.selectedTable,
            selectedWaiterId: state.selectedWaiterId,
            selectedCustomer: state.selectedCustomer,
            deliveryCustomerName: state.deliveryCustomerName,
            deliveryCustomerMobile: state.deliveryCustomerMobile,
            deliveryAddress: state.deliveryAddress,
            orderItems: submittedOrderItems,
            discountType: state.discountType,
            discountPercent: state.discountPercent,
            discountFixedAmount: state.discountFixedAmount,
            discountInput: state.discountInput,
            extraCharges: state.extraCharges,
            netAmount: derived.total,
          }
        : order,
    );

    const freshDraft = createFreshDraft(getNextOrderLabel(updatedOrders));
    currentOrderIdRef.current = '';

    dispatch({
      type: 'PATCH',
      payload: {
        activeOrders: [...updatedOrders, freshDraft],
        activeOrderId: freshDraft.id,
        orderType: freshDraft.orderType,
        selectedTable: freshDraft.selectedTable,
        selectedWaiterId: freshDraft.selectedWaiterId,
        selectedCustomer: freshDraft.selectedCustomer,
        deliveryCustomerName: freshDraft.deliveryCustomerName,
        deliveryCustomerMobile: freshDraft.deliveryCustomerMobile,
        deliveryAddress: freshDraft.deliveryAddress,
        orderItems: freshDraft.orderItems,
        discountType: freshDraft.discountType,
        discountPercent: freshDraft.discountPercent,
        discountFixedAmount: freshDraft.discountFixedAmount,
        discountInput: freshDraft.discountInput,
        extraCharges: freshDraft.extraCharges ?? [],
        finalizeState: 'DRAFT',
      },
    });

    toast.success('Draft submitted. POS is ready for next order.');

    const persistDraft = async () => {
      if (!session?.accessToken) return;

      const parkedDraft = updatedOrders.find(
        (order) => order.id === submittedDraftId,
      );
      const existingId = parkedDraft?.backendOrderId?.trim() || '';
      const priorKotOrderId = existingId || currentOrderIdRef.current.trim();
      const submitState: POSState = {
        ...state,
        activeOrderId: submittedDraftId,
        activeOrders: updatedOrders,
        orderItems: submittedOrderItems,
        orderType: submittedOrderType,
        selectedTable: submittedTable,
        selectedWaiterId: submittedWaiterId,
        selectedCustomer: submittedCustomer,
        deliveryCustomerName: submittedDeliveryCustomerName,
        deliveryCustomerMobile: submittedDeliveryCustomerMobile,
        deliveryAddress: submittedDeliveryAddress,
        discountType: submittedDiscountType,
        discountPercent: submittedDiscountPercent,
        discountFixedAmount: submittedDiscountFixedAmount,
        discountInput: submittedDiscountInput,
      };

      try {
        const draft = await ensureDraftOrder(
          session.accessToken,
          submitState,
          derivePOSState(submitState),
          getSessionUserId(),
          existingId || undefined,
        );

        if (priorKotOrderId && priorKotOrderId !== draft.orderId) {
          migrateKotPrintedRecord(priorKotOrderId, draft.orderId);
        }

        dispatch({
          type: 'UPDATE_PARKED_DRAFT',
          payload: {
            draftId: submittedDraftId,
            backendOrderId: draft.orderId,
            orderItems: draft.orderItems,
            ...(draft.idempotencyKey
              ? { idempotencyKey: draft.idempotencyKey }
              : {}),
          },
        });
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : 'Could not save order to server.',
        );
      }
    };

    void persistDraft();
  };

  const handlers = {
    setSelectedCategory: (selectedCategory: string) =>
      dispatch({ type: 'PATCH', payload: { selectedCategory } }),
    setOrderType: (orderType: typeof state.orderType) =>
      dispatch({ type: 'PATCH', payload: { orderType } }),
    setSelectedWaiterId: (selectedWaiterId: string) =>
      dispatch({ type: 'PATCH', payload: { selectedWaiterId } }),
    setSearchQuery: (searchQuery: string) =>
      dispatch({ type: 'PATCH', payload: { searchQuery } }),
    setCustomerSearch: (customerSearch: string) =>
      dispatch({ type: 'PATCH', payload: { customerSearch } }),
    setDeliveryCustomerName: (deliveryCustomerName: string) => {
      const trimmedName = deliveryCustomerName.trim();
      if (!trimmedName) {
        dispatch({
          type: 'PATCH',
          payload: {
            deliveryCustomerName: '',
            deliveryCustomerMobile: '',
            deliveryAddress: '',
            selectedCustomer: null,
          },
        });
        return;
      }

      const matchedCustomer =
        state.customers.find(
          (customer) =>
            customer.name.trim().toLowerCase() === trimmedName.toLowerCase(),
        ) ?? null;
      if (matchedCustomer) {
        dispatch({
          type: 'PATCH',
          payload: {
            selectedCustomer: matchedCustomer,
            deliveryCustomerName: matchedCustomer.name,
            deliveryCustomerMobile: matchedCustomer.mobileNumber,
            deliveryAddress: matchedCustomer.address ?? '',
          },
        });
        return;
      }

      dispatch({
        type: 'PATCH',
        payload: { deliveryCustomerName, selectedCustomer: null },
      });
    },
    setDeliveryCustomerMobile: (deliveryCustomerMobile: string) =>
      dispatch({ type: 'PATCH', payload: { deliveryCustomerMobile } }),
    setDeliveryAddress: (deliveryAddress: string) =>
      dispatch({ type: 'PATCH', payload: { deliveryAddress } }),
    setDiscountInput: (discountInput: string) =>
      dispatch({ type: 'PATCH', payload: { discountInput } }),
    setDiscountReason: (discountReason: string) =>
      dispatch({ type: 'PATCH', payload: { discountReason } }),
    setDiscountType: (discountType: DiscountType) =>
      dispatch({ type: 'PATCH', payload: { discountType } }),
    setSelectedVariantId: (selectedVariantId: string) =>
      dispatch({ type: 'PATCH', payload: { selectedVariantId } }),
    setEditQuantity: (editQuantity: number) =>
      dispatch({ type: 'PATCH', payload: { editQuantity } }),
    setEditDiscountType: (editDiscountType: DiscountType) =>
      dispatch({ type: 'PATCH', payload: { editDiscountType } }),
    setEditDiscountPercent: (editDiscountPercent: number) =>
      dispatch({ type: 'PATCH', payload: { editDiscountPercent } }),
    setEditDiscountAmount: (editDiscountAmount: number) =>
      dispatch({ type: 'PATCH', payload: { editDiscountAmount } }),
    toggleMobileSidebar,
    openTableModal: () =>
      dispatch({ type: 'PATCH', payload: { isTableModalOpen: true } }),
    closeTableModal: () =>
      dispatch({ type: 'PATCH', payload: { isTableModalOpen: false } }),
    openCustomerModal: () =>
      dispatch({ type: 'PATCH', payload: { isCustomerModalOpen: true } }),
    closeCustomerModal: () =>
      dispatch({ type: 'PATCH', payload: { isCustomerModalOpen: false } }),
    openOrdersModal: () =>
      dispatch({ type: 'PATCH', payload: { isOrdersModalOpen: true } }),
    closeOrdersModal: () =>
      dispatch({ type: 'PATCH', payload: { isOrdersModalOpen: false } }),
    openDiscountModal: () =>
      dispatch({
        type: 'PATCH',
        payload: {
          isDiscountModalOpen: true,
          discountInput:
            state.discountType === 'AMOUNT'
              ? state.discountFixedAmount > 0
                ? String(state.discountFixedAmount)
                : state.discountInput
              : state.discountPercent > 0
                ? String(state.discountPercent)
                : state.discountInput,
        },
      }),
    closeDiscountModal: () =>
      dispatch({ type: 'PATCH', payload: { isDiscountModalOpen: false } }),
    openPaymentModal: () =>
      dispatch({ type: 'PATCH', payload: { isPaymentModalOpen: true } }),
    closePaymentModal: () =>
      dispatch({ type: 'PATCH', payload: { isPaymentModalOpen: false } }),
    openExtraChargeModal: () =>
      dispatch({ type: 'PATCH', payload: { isExtraChargeModalOpen: true } }),
    closeExtraChargeModal: () =>
      dispatch({ type: 'PATCH', payload: { isExtraChargeModalOpen: false } }),
    applyExtraCharges: (extraCharges: { reason: string; amount: number }[]) => {
      dispatch({ type: 'PATCH', payload: { extraCharges } });
      dispatch({ type: 'SYNC_ACTIVE_DRAFT' });
    },
    printKOT: async () => {
      const session = getAuthSession();
      if (!session?.accessToken) {
        toast.error('Session not found.');
        return;
      }
      if (state.orderItems.length === 0) {
        toast.error('Add items before printing KOT.');
        return;
      }
      if (state.orderType === 'TAKEAWAY') {
        const name = state.deliveryCustomerName.trim();
        const mobile = state.deliveryCustomerMobile.trim().replace(/\D/g, '');
        if (!name) {
          toast.error('Customer name is required for take-away orders.');
          return;
        }
        if (!/^[0-9]{10,15}$/.test(mobile)) {
          toast.error(
            'Customer mobile number must be 10-15 digits for take-away orders.',
          );
          return;
        }
      }
      if (!hasKotEligibleItems(state.orderItems)) {
        toast.error('No kitchen (KOT) items in this order.');
        return;
      }

      const activeDraft =
        state.activeOrders.find((order) => order.id === state.activeOrderId) ??
        null;
      let backendOrderId =
        activeDraft?.backendOrderId?.trim() || currentOrderIdRef.current.trim();
      let workingItems = state.orderItems;

      dispatch({ type: 'PATCH', payload: { isSubmitting: true } });
      try {
        clearPosKotPrintCache();
        let serverSyncSkipped = false;

        if (
          !backendOrderId ||
          workingItems.some((item) => !item.serverOrderLineId?.trim())
        ) {
          try {
            const draft = await ensureDraftOrder(
              session.accessToken,
              state,
              derived,
              getSessionUserId(),
              backendOrderId || undefined,
            );
            backendOrderId = draft.orderId;
            workingItems = draft.orderItems;
            linkActiveDraftToBackendOrder(
              backendOrderId,
              workingItems,
              draft.idempotencyKey,
            );
          } catch (error) {
            if (isKotLocalPrintFallbackError(error)) {
              backendOrderId =
                backendOrderId || state.activeOrderId || `local-${Date.now()}`;
              workingItems = state.orderItems;
              serverSyncSkipped = true;

              linkActiveDraftToBackendOrder(
                backendOrderId,
                workingItems,
                createIdempotencyKey(),
              );

              const message = error instanceof Error ? error.message : '';
              if (message.toLowerCase().includes('invoice id')) {
                toast(
                  'Kitchen ticket ready. Server order sync failed (invoice id) — open register account or retry.',
                  { icon: '⚠️' },
                );
              } else {
                toast(
                  'Kitchen ticket ready. Server sync skipped — open a new register account to sync orders.',
                  { icon: '⚠️' },
                );
              }
            } else {
              throw error;
            }
          }
        }

        const kotPlan = getKotPrintPlan(backendOrderId, workingItems);
        if (!kotPlan || kotPlan.linesForPrint.length === 0) {
          toast.error('No new items to send to kitchen.');
          return;
        }

        const html = await renderPosKotHtmlClient(
          session.accessToken,
          state,
          derived,
          kotPlan.linesForPrint,
          {
            cashierName: resolveCashierName(session),
            invoiceNumber: backendOrderId.startsWith('local-')
              ? `POS-${Date.now()}`
              : `ORD-${backendOrderId.slice(0, 8)}`,
          },
        );

        if (!html.trim()) {
          throw new Error('KOT template returned empty HTML.');
        }

        kotPreviewPendingRef.current = {
          backendOrderId,
          lineIds: kotPlan.lineIdsForApi,
          workingItems,
          nextPrintedItems: kotPlan.nextPrintedItems,
          serverSyncSkipped,
        };
        openReceiptPreview('kot', html);
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to print KOT.',
        );
      } finally {
        dispatch({ type: 'PATCH', payload: { isSubmitting: false } });
      }
    },
    printBill: async () => {
      const session = getAuthSession();
      if (!session?.accessToken) {
        toast.error('Session not found.');
        return;
      }
      if (state.orderItems.length === 0) {
        toast.error('Add items before printing the bill.');
        return;
      }
      if (state.orderType === 'TAKEAWAY') {
        const name = state.deliveryCustomerName.trim();
        const mobile = state.deliveryCustomerMobile.trim().replace(/\D/g, '');
        if (!name) {
          toast.error('Customer name is required for take-away orders.');
          return;
        }
        if (!/^[0-9]{10,15}$/.test(mobile)) {
          toast.error(
            'Customer mobile number must be 10-15 digits for take-away orders.',
          );
          return;
        }
      }

      const activeDraft =
        state.activeOrders.find((order) => order.id === state.activeOrderId) ??
        null;
      let backendOrderId =
        activeDraft?.backendOrderId?.trim() || currentOrderIdRef.current.trim();
      let workingItems = state.orderItems;

      dispatch({ type: 'PATCH', payload: { isSubmitting: true } });
      try {
        clearPosBillPrintCache();

        try {
          const draft = await ensureDraftOrder(
            session.accessToken,
            state,
            derived,
            getSessionUserId(),
            backendOrderId || undefined,
          );
          backendOrderId = draft.orderId;
          workingItems = draft.orderItems;
          linkActiveDraftToBackendOrder(
            backendOrderId,
            workingItems,
            draft.idempotencyKey,
          );
        } catch (error) {
          if (isKotLocalPrintFallbackError(error)) {
            backendOrderId =
              backendOrderId || state.activeOrderId || `local-${Date.now()}`;
            workingItems = state.orderItems;

            linkActiveDraftToBackendOrder(
              backendOrderId,
              workingItems,
              createIdempotencyKey(),
            );
          } else {
            throw error;
          }
        }

        const html = await renderPosBillHtml(
          session.accessToken,
          state,
          derived,
          {
            cashierName: resolveCashierName(session),
            invoiceNumber: backendOrderId
              ? `ORD-${backendOrderId.slice(0, 8)}`
              : undefined,
          },
        );

        billPreviewPendingRef.current = {
          backendOrderId,
          workingItems,
        };

        openReceiptPreview('bill', html);
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : 'Failed to load bill preview.',
        );
      } finally {
        dispatch({ type: 'PATCH', payload: { isSubmitting: false } });
      }
    },
    closeReceiptPreviewModal: () => {
      kotPreviewPendingRef.current = null;
      billPreviewPendingRef.current = null;
      dispatch({
        type: 'PATCH',
        payload: {
          isReceiptPreviewModalOpen: false,
          receiptPreviewHtml: '',
          receiptPreviewKind: 'bill',
        },
      });
    },
    printReceiptPreview: async () => {
      const html = state.receiptPreviewHtml.trim();
      if (!html) {
        toast.error('Nothing to print.');
        return;
      }

      const session = getAuthSession();
      if (!session?.accessToken) {
        toast.error('Session not found.');
        return;
      }

      setIsPrintingReceipt(true);
      try {
        let finalItems = state.orderItems;
        let finalBackendOrderId = currentOrderIdRef.current;

        if (
          state.receiptPreviewKind === 'kot' &&
          kotPreviewPendingRef.current
        ) {
          const pending = kotPreviewPendingRef.current;
          const canSyncToServer =
            !pending.serverSyncSkipped &&
            pending.lineIds.length > 0 &&
            !pending.backendOrderId.startsWith('local-');

          finalItems = pending.workingItems;
          finalBackendOrderId = pending.backendOrderId;

          if (canSyncToServer) {
            try {
              const response = await printOrderKOT(
                session.accessToken,
                pending.backendOrderId,
                {
                  orderLineIds: pending.lineIds,
                },
              );
              const printedLineIds =
                response.printedLineIds.length > 0
                  ? response.printedLineIds
                  : pending.lineIds;
              const updatedItems = markLinesKotPrinted(
                pending.workingItems,
                printedLineIds,
              );

              finalItems = updatedItems;
              finalBackendOrderId = pending.backendOrderId;

              dispatch({ type: 'SET_ORDER_ITEMS', payload: updatedItems });
              dispatch({
                type: 'SET_ACTIVE_ORDERS',
                payload: state.activeOrders.map((order) =>
                  order.id === state.activeOrderId
                    ? {
                        ...order,
                        backendOrderId: pending.backendOrderId,
                        orderItems: updatedItems,
                      }
                    : order,
                ),
              });
            } catch (error) {
              const status =
                error instanceof PrintOrderApiError ? error.status : 0;
              if (status !== 404 && status !== 405 && status !== 502) {
                throw error;
              }
            }
          }

          saveKotPrintedRecord({
            orderId: pending.backendOrderId,
            printedItems: pending.nextPrintedItems,
          });
          kotPreviewPendingRef.current = null;
        } else if (
          state.receiptPreviewKind === 'bill' &&
          billPreviewPendingRef.current
        ) {
          const pending = billPreviewPendingRef.current;
          finalItems = pending.workingItems;
          finalBackendOrderId = pending.backendOrderId;
          billPreviewPendingRef.current = null;
        }

        openPrintWindow(
          html,
          state.receiptPreviewKind === 'kot' ? 'KOT' : 'Bill',
        );
        kotPreviewPendingRef.current = null;
        billPreviewPendingRef.current = null;
        dispatch({
          type: 'PATCH',
          payload: {
            isReceiptPreviewModalOpen: false,
            receiptPreviewHtml: '',
            receiptPreviewKind: 'bill',
          },
        });

        submitAndClearActiveOrder(finalItems, finalBackendOrderId);
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to print receipt.',
        );
      } finally {
        window.setTimeout(() => setIsPrintingReceipt(false), 600);
      }
    },
    clearOrder: () => {
      const activeDraft =
        state.activeOrders.find((order) => order.id === state.activeOrderId) ??
        null;
      const isEmptyWorkingDraft =
        !activeDraft ||
        (activeDraft.orderItems.length === 0 &&
          !activeDraft.backendOrderId?.trim());

      currentOrderIdRef.current = '';

      if (isEmptyWorkingDraft) {
        dispatch({
          type: 'PATCH',
          payload: {
            orderType: 'TAKEAWAY',
            selectedTable: '',
            selectedWaiterId: '',
            selectedCustomer: null,
            deliveryCustomerName: '',
            deliveryCustomerMobile: '',
            deliveryAddress: '',
            orderItems: [],
            discountType: 'PERCENT',
            discountPercent: 0,
            discountFixedAmount: 0,
            discountInput: '',
            discountReason: '',
            extraCharges: [],
            finalizeState: 'DRAFT',
          },
        });
        return;
      }

      let updatedOrders = [...state.activeOrders];
      let emptyDraft = updatedOrders.find(
        (order) =>
          order.id !== state.activeOrderId &&
          order.orderItems.length === 0 &&
          !order.backendOrderId?.trim(),
      );

      if (!emptyDraft) {
        emptyDraft = createFreshDraft(getNextOrderLabel(updatedOrders));
        updatedOrders = [...updatedOrders, emptyDraft];
      }

      dispatch({
        type: 'SET_ACTIVE_ORDERS',
        payload: updatedOrders,
      });
      dispatch({ type: 'SET_ACTIVE_ORDER_ID', payload: emptyDraft.id });
      dispatch({ type: 'LOAD_DRAFT', payload: emptyDraft });
    },
    updateQty: (lineId: string, delta: number) =>
      dispatch({
        type: 'SET_ORDER_ITEMS',
        payload: updateOrderQty(state.orderItems, lineId, delta),
      }),
    updateItemDetails: (
      lineId: string,
      next: {
        quantity: number;
        price: number;
        itemDiscountType: 'PERCENT' | 'AMOUNT';
        itemDiscountPercent: number;
        itemDiscountAmount: number;
      },
    ) =>
      dispatch({
        type: 'SET_ORDER_ITEMS',
        payload: updateOrderItemDetails(state.orderItems, lineId, next),
      }),
    toggleAddonSelection: (addonId: string) =>
      dispatch({
        type: 'PATCH',
        payload: {
          selectedAddonIds: state.selectedAddonIds.includes(addonId)
            ? state.selectedAddonIds.filter((id) => id !== addonId)
            : [...state.selectedAddonIds, addonId],
        },
      }),
    closeItemOptionsModal: () =>
      dispatch({
        type: 'PATCH',
        payload: {
          isItemOptionsModalOpen: false,
          selectedMenuItem: null,
          selectedVariantId: '',
          selectedAddonIds: [],
          editingItemLineId: '',
          editQuantity: 1,
          editDiscountType: 'PERCENT',
          editDiscountPercent: 0,
          editDiscountAmount: 0,
        },
      }),
    handleMenuItemClick: (item: MenuItem) => {
      const defaultVariant = getAutoSelectedVariant(item);
      if (!requiresItemConfigurationModal(item)) {
        dispatch({
          type: 'SET_ORDER_ITEMS',
          payload: addItemToOrder(state.orderItems, item, defaultVariant, []),
        });
        return;
      }
      dispatch({
        type: 'PATCH',
        payload: {
          selectedMenuItem: item,
          selectedVariantId: defaultVariant?.id || '',
          selectedAddonIds: [],
          editQuantity: 1,
          editDiscountType: 'PERCENT',
          editDiscountPercent: 0,
          editDiscountAmount: 0,
          isItemOptionsModalOpen: true,
        },
      });
    },
    submitItemConfigurations: (configs: ItemConfigurationSubmit[]) => {
      if (!state.selectedMenuItem || configs.length === 0) return;

      const closeModalPayload = {
        isItemOptionsModalOpen: false,
        selectedMenuItem: null,
        selectedVariantId: '',
        selectedAddonIds: [],
        editingItemLineId: '',
        editQuantity: 1,
        editDiscountType: 'PERCENT' as DiscountType,
        editDiscountPercent: 0,
        editDiscountAmount: 0,
      };

      if (state.editingItemLineId) {
        const config = configs[0];
        const variant = getVariantById(
          state.selectedMenuItem,
          config.variantId,
        );
        const addons = resolveSelectedAddons(
          state.selectedMenuItem,
          config.addonIds,
        );
        const unitPrice =
          (variant?.price ?? state.selectedMenuItem.price) +
          getAddonsUnitTotal(addons);
        const updatedItems = state.orderItems.map((item) => {
          if (item.lineId !== state.editingItemLineId) return item;
          return {
            ...item,
            variantId: variant?.id,
            variantName: variant?.name,
            addons,
            quantity: config.quantity,
            price: unitPrice,
            notes: config.notes.trim() || undefined,
          };
        });
        dispatch({
          type: 'PATCH',
          payload: { ...closeModalPayload, orderItems: updatedItems },
        });
        return;
      }

      const payloads = configs.map((config) => ({
        variant: getVariantById(state.selectedMenuItem, config.variantId),
        addons: resolveSelectedAddons(state.selectedMenuItem, config.addonIds),
        quantity: config.quantity,
        notes: config.notes,
      }));

      dispatch({
        type: 'PATCH',
        payload: {
          ...closeModalPayload,
          orderItems: addItemConfigurationsToOrder(
            state.orderItems,
            state.selectedMenuItem,
            payloads,
          ),
        },
      });
    },
    handleItemEditClick: (item: OrderItem) => {
      dispatch({
        type: 'PATCH',
        payload: {
          selectedMenuItem: item as MenuItem,
          selectedVariantId: item.variantId || '',
          selectedAddonIds: [],
          editingItemLineId: item.lineId,
          editQuantity: item.quantity,
          isItemOptionsModalOpen: true,
        },
      });
    },
    switchDraftOrder: (draftId: string) => {
      const session = getAuthSession();
      const netTotal = derived.total;

      void (async () => {
        let updatedOrders = state.activeOrders.map((order) =>
          order.id === state.activeOrderId
            ? snapshotActiveDraftOrder(order, state, netTotal)
            : order,
        );

        let target = updatedOrders.find((order) => order.id === draftId);
        if (!target) return;

        const backendOrderId = target.backendOrderId?.trim();
        if (session?.accessToken && backendOrderId) {
          try {
            const freshOrder = await fetchOrderById(
              session.accessToken,
              backendOrderId,
            );
            if (freshOrder) {
              const remapped = mapServerOrderToDraft(
                freshOrder,
                state.tables,
                state.customers,
              );
              target = {
                ...remapped,
                id: target.id,
                label: target.label.trim() || remapped.label,
              };
              updatedOrders = updatedOrders.map((order) =>
                order.id === draftId ? target! : order,
              );
            }
          } catch {
            /* use cached draft */
          }
        }

        dispatch({ type: 'SET_ACTIVE_ORDERS', payload: updatedOrders });
        dispatch({ type: 'LOAD_DRAFT', payload: target });
        dispatch({ type: 'SET_ACTIVE_ORDER_ID', payload: target.id });
        currentOrderIdRef.current = target.backendOrderId?.trim() ?? '';
      })();
    },
    saveCurrentAsDraftAndClear: () => {
      if (state.orderItems.length === 0)
        return toast.error('Add items before submitting draft.');
      if (state.orderType === 'TAKEAWAY') {
        const name = state.deliveryCustomerName.trim();
        const mobile = state.deliveryCustomerMobile.trim().replace(/\D/g, '');
        if (!name)
          return toast.error('Customer name is required for take-away orders.');
        if (!/^[0-9]{10,15}$/.test(mobile)) {
          return toast.error(
            'Customer mobile number must be 10-15 digits for take-away orders.',
          );
        }
      }

      submitAndClearActiveOrder();
    },
    applyOrderDiscountPanel: (
      discountTypeArg: DiscountType,
      value: number,
      reason: string,
    ) => {
      const parsed = value;
      if (!Number.isFinite(parsed) || parsed < 0) {
        return toast.error('Enter a valid discount value.');
      }

      const subtotal = derived.subtotal;
      if (subtotal <= 0)
        return toast.error('Add items before applying a discount.');

      if (discountTypeArg === 'PERCENT') {
        if (parsed > 100)
          return toast.error('Percentage discount cannot exceed 100%.');
        dispatch({
          type: 'PATCH',
          payload: {
            discountType: 'PERCENT',
            discountPercent: parsed,
            discountFixedAmount: 0,
            discountInput: String(parsed),
            discountReason: reason,
          },
        });
        return;
      }

      const capped = Math.min(parsed, subtotal);
      dispatch({
        type: 'PATCH',
        payload: {
          discountType: 'AMOUNT',
          discountPercent: 0,
          discountFixedAmount: capped,
          discountInput: String(capped),
          discountReason: reason,
        },
      });
    },
    applyItemDiscountPanel: (
      lineIds: string[],
      discountTypeArg: DiscountType,
      value: number,
      reason: string,
    ) => {
      if (lineIds.length === 0) return toast.error('Select at least one item.');
      if (!Number.isFinite(value) || value < 0)
        return toast.error('Enter a valid discount value.');
      if (discountTypeArg === 'PERCENT' && value > 100)
        return toast.error('Percentage discount cannot exceed 100%.');

      dispatch({
        type: 'SET_ORDER_ITEMS',
        payload: applyItemDiscounts(
          state.orderItems,
          lineIds,
          discountTypeArg,
          value,
        ),
      });
      if (reason.trim()) {
        dispatch({ type: 'PATCH', payload: { discountReason: reason } });
      }
      toast.success('Item discount applied.');
    },
    applyDiscount: (
      discountTypeArg?: DiscountType,
      discountInputArg?: string,
    ) => {
      const mode = discountTypeArg ?? state.discountType;
      const rawInput = discountInputArg ?? state.discountInput;
      const parsed = Number(rawInput);
      if (!Number.isFinite(parsed) || parsed < 0) {
        return toast.error('Enter a valid discount value.');
      }

      const subtotal = derived.subtotal;
      if (subtotal <= 0)
        return toast.error('Add items before applying a discount.');

      if (mode === 'PERCENT') {
        if (parsed > 100)
          return toast.error('Percentage discount cannot exceed 100%.');
        dispatch({
          type: 'PATCH',
          payload: {
            discountType: 'PERCENT',
            discountPercent: parsed,
            discountFixedAmount: 0,
            discountInput: String(parsed),
            isDiscountModalOpen: false,
          },
        });
        return;
      }

      const capped = Math.min(parsed, subtotal);
      dispatch({
        type: 'PATCH',
        payload: {
          discountType: 'AMOUNT',
          discountPercent: 0,
          discountFixedAmount: capped,
          discountInput: String(capped),
          isDiscountModalOpen: false,
        },
      });
    },
    selectCustomer: (customer: typeof state.selectedCustomer) =>
      dispatch({
        type: 'PATCH',
        payload: {
          selectedCustomer: customer,
          deliveryCustomerName: customer?.name ?? state.deliveryCustomerName,
          deliveryCustomerMobile:
            customer?.mobileNumber ?? state.deliveryCustomerMobile,
          deliveryAddress: customer?.address ?? state.deliveryAddress,
          isCustomerModalOpen: false,
        },
      }),
    createCustomer: async (
      nameInput: string,
      mobileInput: string,
      addressInput: string,
    ) => {
      const name = nameInput.trim();
      const mobileRaw = mobileInput.trim();
      const mobileNumber = mobileRaw.replace(/\D/g, '');
      void addressInput;

      if (!name) return toast.error('Customer name is required.');
      if (!mobileRaw) return toast.error('Mobile number is required.');
      if (!/^[0-9]{10,15}$/.test(mobileNumber)) {
        return toast.error(
          'Mobile number must be 10-15 digits (numbers only).',
        );
      }

      const session = getAuthSession();
      if (!session?.accessToken)
        return toast.error('Session expired. Please sign in again.');

      setIsCreatingCustomer(true);
      try {
        const created = await createCustomer(session.accessToken, {
          name,
          mobileNumber,
        });
        const normalized = normalizePosCustomers([created])[0];
        if (!normalized)
          throw new Error('Failed to normalize created customer.');
        const exists = state.customers.some(
          (customer) => customer.id === normalized.id,
        );
        dispatch({
          type: 'PATCH',
          payload: {
            customers: exists
              ? state.customers
              : [normalized, ...state.customers],
            selectedCustomer: normalized,
            isCustomerModalOpen: false,
            customerSearch: '',
          },
        });
        toast.success('Customer added successfully.');
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to create customer.',
        );
      } finally {
        setIsCreatingCustomer(false);
      }
    },
    selectTable: async (tableId: string) => {
      dispatch({
        type: 'PATCH',
        payload: {
          selectedTable: tableId,
          isTableModalOpen: false,
          orderType: 'DINEIN',
        },
      });
      const session = getAuthSession();
      if (!session?.accessToken) return;
      try {
        await restoreOpenOrderForTable(session.accessToken, tableId, {
          quiet: false,
        });
      } catch {
        // If lookup fails, cashier can still continue and create a new order later.
      }
    },
    pay: async (payments: SplitPaymentLine[]) => {
      if (state.orderItems.length === 0) return;
      const session = getAuthSession();
      if (!session?.accessToken)
        return toast.error('Session expired. Please sign in again.');
      const normalizedPayments = payments
        .filter((payment) => payment.method !== 'CREDIT')
        .map((payment) => ({
          method: payment.method,
          amount: Number.isFinite(payment.amount)
            ? Math.max(payment.amount, 0)
            : 0,
        }))
        .filter((payment) => payment.amount > 0);
      const totalPaid = normalizedPayments.reduce(
        (sum, payment) => sum + payment.amount,
        0,
      );
      if (totalPaid - derived.total > 0.01) {
        return toast.error(
          `Total paid cannot exceed LKR ${derived.total.toFixed(2)}.`,
        );
      }
      const hasOutstandingBalance = derived.total - totalPaid > 0.01;

      let customerForSale = state.selectedCustomer;
      if (state.orderType === 'DELIVERY') {
        const name = state.deliveryCustomerName.trim();
        const mobile = state.deliveryCustomerMobile.trim().replace(/\D/g, '');
        const address = state.deliveryAddress.trim();
        if (!name)
          return toast.error('Customer name is required for delivery orders.');
        if (!/^[0-9]{10,15}$/.test(mobile)) {
          return toast.error(
            'Customer mobile number must be 10-15 digits for delivery orders.',
          );
        }
        if (!address)
          return toast.error(
            'Delivery address is required for delivery orders.',
          );
      }
      if (state.orderType === 'TAKEAWAY') {
        const name = state.deliveryCustomerName.trim();
        const mobile = state.deliveryCustomerMobile.trim().replace(/\D/g, '');
        if (!name)
          return toast.error('Customer name is required for take-away orders.');
        if (!/^[0-9]{10,15}$/.test(mobile)) {
          return toast.error(
            'Customer mobile number must be 10-15 digits for take-away orders.',
          );
        }
      }
      if (
        hasOutstandingBalance &&
        !customerForSale &&
        !state.deliveryCustomerName.trim()
      ) {
        dispatch({ type: 'PATCH', payload: { isCustomerModalOpen: true } });
        return toast.error('Select a customer for credit payment.');
      }
      if (!derived.resolvedRegisterId)
        return toast.error(
          'Cashier must select a register before creating orders.',
        );

      if (hasOutstandingBalance && !customerForSale) {
        const customerName = state.deliveryCustomerName.trim();
        const customerMobile = state.deliveryCustomerMobile
          .trim()
          .replace(/\D/g, '');
        const matchedCustomer =
          state.customers.find(
            (customer) =>
              customer.name.trim().toLowerCase() ===
                customerName.toLowerCase() ||
              customer.mobileNumber.replace(/\D/g, '') === customerMobile,
          ) ?? null;

        try {
          if (matchedCustomer) {
            customerForSale = matchedCustomer;
            dispatch({
              type: 'PATCH',
              payload: { selectedCustomer: matchedCustomer },
            });
          } else if (customerName) {
            const resolved = await resolvePosCustomerByMobile(
              session.accessToken,
              state.customers,
              customerName,
              customerMobile,
            );
            if (!resolved.selectedCustomer) {
              throw new Error('Failed to resolve customer.');
            }

            customerForSale = resolved.selectedCustomer;
            dispatch({
              type: 'PATCH',
              payload: {
                customers: resolved.customers,
                selectedCustomer: resolved.selectedCustomer,
              },
            });
          }
        } catch (error) {
          return toast.error(
            error instanceof Error
              ? error.message
              : 'Failed to create customer.',
          );
        }
      }

      dispatch({
        type: 'PATCH',
        payload: { isSubmitting: true, finalizeState: 'FINALIZING' },
      });
      try {
        let orderAccessToken = session.accessToken;
        if (session.user.registerId !== derived.resolvedRegisterId) {
          const selectRegisterResponse = await selectRegister(
            session.accessToken,
            derived.resolvedRegisterId,
          );
          try {
            clearPosPrintCache();
            const updatedSession = applyRegisterSelection(
              selectRegisterResponse,
              session,
              derived.resolvedRegisterId,
              state.registerCatalog
                .find((register) => register.id === derived.resolvedRegisterId)
                ?.name?.trim(),
            );
            orderAccessToken = updatedSession.accessToken;
            saveAuthSession(updatedSession);
          } catch {
            saveAuthSession({
              ...session,
              registerId: derived.resolvedRegisterId,
              requiresRegisterSelection: false,
              user: {
                ...session.user,
                registerId: derived.resolvedRegisterId,
                register:
                  state.registerCatalog
                    .find(
                      (register) => register.id === derived.resolvedRegisterId,
                    )
                    ?.name?.trim() ||
                  session.user.register?.trim() ||
                  derived.resolvedRegisterId,
              },
            });
          }
        }
        const saleState = customerForSale
          ? { ...state, selectedCustomer: customerForSale }
          : state;
        const isCreditSale = derived.total - totalPaid > 0.01;
        const existingBackendOrderId =
          state.activeOrders
            .find((order) => order.id === state.activeOrderId)
            ?.backendOrderId?.trim() || currentOrderIdRef.current.trim();
        const orderResponse = await finalizeSaleOrder(
          orderAccessToken,
          saleState,
          derived,
          getSessionUserId(),
          {
            payments: normalizedPayments,
            method: normalizedPayments[0]?.method as PaymentMethod | undefined,
            existingOrderId: existingBackendOrderId || undefined,
            idempotencyKey: derived.activeOrder?.idempotencyKey,
          },
        );

        const resolvedOrderId = (() => {
          const root = asRecord(orderResponse);
          const data = asRecord(root?.data);
          const order = asRecord(data?.order) ?? asRecord(root?.order);
          const nodes = [root, data, order].filter(
            (node): node is Record<string, unknown> => Boolean(node),
          );
          const idKeys = [
            'id',
            'saleOrderId',
            'sale_order_id',
            'orderId',
            'order_id',
            'invoiceId',
            'invoice_id',
          ];
          for (const node of nodes) {
            const id = getStringFromKeys(node, idKeys);
            if (id) return id;
          }
          return existingBackendOrderId &&
            !existingBackendOrderId.startsWith('local-')
            ? existingBackendOrderId
            : '';
        })();

        if (resolvedOrderId) {
          currentOrderIdRef.current = resolvedOrderId;
          dispatch({
            type: 'SET_ACTIVE_ORDERS',
            payload: state.activeOrders.map((order) =>
              order.id === state.activeOrderId
                ? { ...order, backendOrderId: resolvedOrderId }
                : order,
            ),
          });
        }

        // Backend PATCH /orders/{id}/close is not used yet — order finalize via POST only.
        /*
        if (resolvedOrderId) {
          try {
            await closeOrderBill(orderAccessToken, resolvedOrderId, isCreditSale);
          } catch (closeError) {
            if (!isOrderAlreadyClosedError(closeError)) {
              throw closeError;
            }
          }
        }
        */
        void isCreditSale;

        toast.success('Order placed successfully.');

        if (resolvedOrderId) {
          try {
            const billPayments = [
              ...normalizedPayments.map((payment) => ({
                method: PAYMENT_METHOD_TO_API[payment.method],
                methodLabel: formatPaymentMethodCode(
                  PAYMENT_METHOD_TO_API[payment.method],
                ),
                amount: payment.amount,
              })),
              ...(hasOutstandingBalance
                ? [
                    {
                      method: 'CREDIT',
                      methodLabel: formatPaymentMethodCode('CREDIT'),
                      amount: Math.max(derived.total - totalPaid, 0),
                    },
                  ]
                : []),
            ];
            clearPosBillPrintCache();
            const billHtml = await renderPosBillHtml(
              orderAccessToken,
              saleState,
              derived,
              {
                cashierName: resolveCashierName(session),
                invoiceNumber: `ORD-${resolvedOrderId.slice(0, 8)}`,
                payments: billPayments,
              },
            );
            if (billHtml.trim()) {
              openReceiptPreview('bill', billHtml);
            }
          } catch {
            /* Bill preview is best-effort after payment */
          }
        }

        if (orderResponse && typeof orderResponse === 'object') {
          const responseBody = orderResponse as Record<string, unknown>;
          const warningCandidates = [
            responseBody.stockWarnings,
            responseBody.warnings,
            responseBody.alerts,
            responseBody.messages,
          ];
          const warningText = warningCandidates
            .flatMap((candidate) =>
              Array.isArray(candidate)
                ? candidate.map((item) =>
                    typeof item === 'string' ? item.trim() : '',
                  )
                : [],
            )
            .filter(Boolean)
            .join('\n');
          if (warningText)
            toast.error(`Stock warnings:\n${warningText}`, { duration: 6000 });
        }
        const priorBackendOrderId =
          state.activeOrders
            .find((order) => order.id === state.activeOrderId)
            ?.backendOrderId?.trim() || currentOrderIdRef.current.trim();
        if (priorBackendOrderId) clearKotPrintedRecord(priorBackendOrderId);
        if (resolvedOrderId) clearKotPrintedRecord(resolvedOrderId);

        const updatedSession = getAuthSession();
        const persistedId =
          updatedSession?.user?.registerId?.trim() ||
          updatedSession?.registerId?.trim() ||
          derived.resolvedRegisterId;
        currentOrderIdRef.current = '';
        const remainingDrafts = state.activeOrders.filter(
          (order) => order.id !== state.activeOrderId,
        );
        const fallbackDraft = createFreshDraft('Order 1');
        const nextDraft = remainingDrafts[0] ?? fallbackDraft;
        const nextOrders =
          remainingDrafts.length > 0 ? remainingDrafts : [fallbackDraft];
        dispatch({
          type: 'PATCH',
          payload: {
            sessionRegisterId: persistedId || state.sessionRegisterId,
            sessionRegisterName:
              (persistedId
                ? state.registerCatalog
                    .find((register) => register.id === persistedId)
                    ?.name?.trim() ||
                  updatedSession?.user?.register?.trim() ||
                  persistedId
                : state.sessionRegisterName) || '',
            activeOrders: nextOrders,
            activeOrderId: nextDraft.id,
            orderType: nextDraft.orderType,
            selectedTable: nextDraft.selectedTable,
            selectedWaiterId: nextDraft.selectedWaiterId,
            selectedCustomer: nextDraft.selectedCustomer,
            deliveryCustomerName: nextDraft.deliveryCustomerName,
            deliveryCustomerMobile: nextDraft.deliveryCustomerMobile,
            deliveryAddress: nextDraft.deliveryAddress,
            orderItems: nextDraft.orderItems,
            discountType: nextDraft.discountType,
            discountPercent: nextDraft.discountPercent,
            discountFixedAmount: nextDraft.discountFixedAmount,
            discountInput: nextDraft.discountInput,
            extraCharges: nextDraft.extraCharges ?? [],
            isPaymentModalOpen: false,
            finalizeState: 'DRAFT',
          },
        });
      } catch (error) {
        dispatch({ type: 'PATCH', payload: { finalizeState: 'FAILED' } });
        toast.error(
          error instanceof Error ? error.message : 'Failed to create bill.',
        );
      } finally {
        dispatch({ type: 'PATCH', payload: { isSubmitting: false } });
      }
    },
  };

  return {
    state,
    derived,
    handlers,
    sidebar,
    orderTypeLabel,
    tableStatusClass,
    isCreatingCustomer,
    isPrintingReceipt,
  };
};
