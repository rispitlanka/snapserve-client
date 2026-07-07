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
  pickMenuItemIdFromOrderLine,
  pickOrderLineIdFromRow,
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
import {
  ensurePosCustomerForOrder,
  findPosCustomerByMobile,
  resolvePosCustomerByMobile,
} from '../domain/resolve-pos-customer';
import {
  resolveTableIdFromOrder,
  getTableRefFromOrder,
} from '../domain/resolve-pos-table';
import type { ItemConfigurationSubmit } from '../domain/item-configuration';
import {
  getSessionUserId,
  normalizePosCustomers,
} from '../domain/pos.normalizers';
import { posReducer } from '../state/pos.reducer';
import { derivePOSState } from '../state/pos.selectors';
import {
  createIdempotencyKey,
  initialPOSState,
  orderTypeLabel,
  tableStatusClass,
  type ActiveDraftOrder,
  type DiscountType,
  PAYMENT_METHOD_TO_API,
  type PaymentMethod,
  type PosTable,
  type POSState,
  type SplitPaymentLine,
} from '../state/pos.types';
import type { CustomerChoice, MenuItem, OrderItem } from '../types';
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

const getTableIdFromOrder = (order: Record<string, unknown>): string =>
  getTableRefFromOrder(order);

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
  if (getTableIdFromOrder(order)) return 'DINEIN';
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

const getOrderExtraCharges = (
  order: Record<string, unknown>,
): Array<{ reason: string; amount: number }> => {
  for (const root of getOrderRecordRoots(order)) {
    const extraChargesRaw = root.extraCharges;
    if (!Array.isArray(extraChargesRaw) || extraChargesRaw.length === 0) {
      continue;
    }
    const parsed: Array<{ reason: string; amount: number }> = [];
    for (const ec of extraChargesRaw) {
      const rec = asRecord(ec);
      if (!rec) continue;
      const amount = readApiNumber(rec.amount);
      if (amount <= 0) continue;
      parsed.push({
        reason: readApiString(rec.reason) || 'Extra Charge',
        amount,
      });
    }
    if (parsed.length > 0) return parsed;
  }

  const singleExtra = readApiNumber(order.extraCharge);
  if (singleExtra > 0) {
    return [{ reason: 'Extra Charge', amount: singleExtra }];
  }

  return [];
};

type ResolvedOrderCustomer = {
  selectedCustomer: CustomerChoice | null;
  deliveryCustomerName: string;
  deliveryCustomerMobile: string;
  deliveryAddress: string;
};

const resolveOrderCustomerDetails = (
  order: Record<string, unknown>,
  customers: CustomerChoice[],
): ResolvedOrderCustomer => {
  let customerId = '';
  let customerName = '';
  let customerMobile = '';
  let customerAddress = '';

  for (const root of getOrderRecordRoots(order)) {
    const nested = asRecord(root.customer);
    if (!customerId) {
      customerId =
        readApiString(nested?.id) ||
        readApiString(root.customerId) ||
        readApiString(root.customer_id);
    }
    if (!customerName) {
      customerName =
        readApiString(nested?.name) ||
        readApiString(root.customerName) ||
        readApiString(root.customer_name);
    }
    if (!customerMobile) {
      customerMobile =
        readApiString(nested?.mobileNumber) ||
        readApiString(nested?.mobile_number) ||
        readApiString(root.customerMobile) ||
        readApiString(root.customer_mobile) ||
        readApiString(root.mobileNumber) ||
        readApiString(root.mobile_number);
    }
    if (!customerAddress) {
      customerAddress =
        readApiString(nested?.address) ||
        readApiString(root.deliveryAddress) ||
        readApiString(root.delivery_address) ||
        readApiString(root.address);
    }
  }

  if (customerId && (!customerName || !customerMobile)) {
    const fromCatalog = customers.find((row) => row.id === customerId);
    if (fromCatalog) {
      customerName = customerName || fromCatalog.name;
      customerMobile = customerMobile || fromCatalog.mobileNumber;
      customerAddress = customerAddress || fromCatalog.address?.trim() || '';
    }
  }

  const catalogMatch = customerId
    ? customers.find((row) => row.id === customerId)
    : undefined;
  const selectedCustomer: CustomerChoice | null =
    customerId || customerName || customerMobile
      ? (catalogMatch ?? {
          id: customerId || `order-customer-${customerName || customerMobile}`,
          name: customerName,
          mobileNumber: customerMobile,
          ...(customerAddress ? { address: customerAddress } : {}),
        })
      : null;

  return {
    selectedCustomer,
    deliveryCustomerName: customerName,
    deliveryCustomerMobile: customerMobile,
    deliveryAddress: customerAddress,
  };
};

const draftHasCustomerDisplay = (draft: ActiveDraftOrder): boolean => {
  const name =
    draft.selectedCustomer?.name?.trim() || draft.deliveryCustomerName.trim();
  const phone =
    draft.selectedCustomer?.mobileNumber?.trim() ||
    draft.deliveryCustomerMobile.trim();
  return Boolean(name || phone);
};

const mergeDraftCustomerDetails = (
  remapped: ActiveDraftOrder,
  existing: ActiveDraftOrder,
): Pick<
  ActiveDraftOrder,
  | 'selectedCustomer'
  | 'deliveryCustomerName'
  | 'deliveryCustomerMobile'
  | 'deliveryAddress'
> => {
  if (draftHasCustomerDisplay(remapped)) {
    return {
      selectedCustomer: remapped.selectedCustomer,
      deliveryCustomerName: remapped.deliveryCustomerName,
      deliveryCustomerMobile: remapped.deliveryCustomerMobile,
      deliveryAddress: remapped.deliveryAddress,
    };
  }
  if (draftHasCustomerDisplay(existing)) {
    return {
      selectedCustomer: existing.selectedCustomer,
      deliveryCustomerName: existing.deliveryCustomerName,
      deliveryCustomerMobile: existing.deliveryCustomerMobile,
      deliveryAddress: existing.deliveryAddress,
    };
  }
  return {
    selectedCustomer: remapped.selectedCustomer ?? existing.selectedCustomer,
    deliveryCustomerName:
      remapped.deliveryCustomerName || existing.deliveryCustomerName,
    deliveryCustomerMobile:
      remapped.deliveryCustomerMobile || existing.deliveryCustomerMobile,
    deliveryAddress: remapped.deliveryAddress || existing.deliveryAddress,
  };
};

const readApiString = (value: unknown): string => {
  if (typeof value === 'string') return value.trim();
  if (value == null) return '';
  return String(value).trim();
};

const readApiNumber = (value: unknown): number => {
  const parsed = Number(readApiString(value));
  return Number.isFinite(parsed) ? parsed : 0;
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
  serviceChargeEnabled: state.serviceChargeEnabled,
  serviceChargeType: state.serviceChargeType,
  serviceChargeValue: state.serviceChargeValue,
  netAmount: netTotal,
});

const draftToWorkspacePatch = (draft: ActiveDraftOrder): Partial<POSState> => ({
  orderType: draft.orderType,
  selectedTable: draft.selectedTable,
  selectedWaiterId: draft.selectedWaiterId,
  selectedCustomer: draft.selectedCustomer,
  deliveryCustomerName: draft.deliveryCustomerName,
  deliveryCustomerMobile: draft.deliveryCustomerMobile,
  deliveryAddress: draft.deliveryAddress,
  orderItems: draft.orderItems,
  discountType: draft.discountType,
  discountPercent: draft.discountPercent,
  discountFixedAmount: draft.discountFixedAmount,
  discountInput: draft.discountInput,
  discountReason: draft.discountReason,
  extraCharges: draft.extraCharges ?? [],
  serviceChargeEnabled: draft.serviceChargeEnabled ?? false,
  serviceChargeType: draft.serviceChargeType ?? 'PERCENTAGE',
  serviceChargeValue: draft.serviceChargeValue ?? 0,
});

const toRestoredOrderItems = (order: Record<string, unknown>): OrderItem[] => {
  const lineRows = getOrderLineRecords(order);

  return lineRows
    .map((line, index) => {
      const menuItemId =
        pickMenuItemIdFromOrderLine(line) || readApiString(line.itemId);
      const serverLineId = pickOrderLineIdFromRow(line);
      const variantId = readApiString(line.variantId) || undefined;
      const quantity = Math.max(
        1,
        Math.floor(readApiNumber(line.quantity) || 1),
      );
      const unitPrice = readApiNumber(line.unitPrice ?? line.price);
      const lineDiscount = readApiNumber(line.discount);
      const cartLineId = menuItemId
        ? `restored-${menuItemId}-${variantId ?? 'default'}-${serverLineId || index}`
        : `restored-line-${index + 1}`;

      const addonsRaw = line.addons;
      const addons = Array.isArray(addonsRaw)
        ? addonsRaw
            .map((addon) => {
              const addonRecord = asRecord(addon);
              if (!addonRecord) return null;
              const addonId =
                readApiString(addonRecord.addonId) ||
                readApiString(addonRecord.id);
              if (!addonId) return null;
              return {
                id: addonId,
                name:
                  readApiString(addonRecord.name) ||
                  readApiString(addonRecord.addonName) ||
                  'Addon',
                price: readApiNumber(
                  addonRecord.price ?? addonRecord.unitPrice,
                ),
              };
            })
            .filter(
              (addon): addon is { id: string; name: string; price: number } =>
                Boolean(addon),
            )
        : [];

      if (!menuItemId) return null;

      return {
        id: menuItemId,
        menuItemId,
        lineId: cartLineId,
        serverOrderLineId: serverLineId || undefined,
        kotPrinted: line.kotPrintedAt != null || line.kotPrinted === true,
        kotEnabled: true,
        name:
          readApiString(line.menuItemName) ||
          readApiString(line.name) ||
          `Item ${index + 1}`,
        category: 'General',
        price: Math.max(0, unitPrice),
        quantity,
        variantId,
        variantName: readApiString(line.variantName) || undefined,
        addons,
        itemDiscountType: lineDiscount > 0 ? 'AMOUNT' : 'PERCENT',
        itemDiscountPercent: 0,
        itemDiscountAmount: Math.max(0, lineDiscount),
      } as OrderItem;
    })
    .filter((item): item is OrderItem => item != null && item.quantity > 0);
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
  tables: PosTable[],
  customers: CustomerChoice[],
): ActiveDraftOrder => {
  const orderId = readApiString(order.id);
  const invoiceId = readApiString(order.invoiceId);
  const orderType = resolveDraftOrderType(order);

  const netAmount = readApiNumber(order.netAmount ?? order.totalAmount);
  const billDiscountType = readApiString(order.billDiscountType).toUpperCase();
  const billDiscountValue = readApiNumber(order.billDiscountValue);
  const legacyDiscount = readApiNumber(order.discount);
  let discountType: DiscountType = 'AMOUNT';
  let discountPercent = 0;
  let discountFixedAmount = 0;
  if (billDiscountType.includes('PERCENT') && billDiscountValue > 0) {
    discountType = 'PERCENT';
    discountPercent = Math.min(Math.max(billDiscountValue, 0), 100);
  } else if (billDiscountValue > 0) {
    discountFixedAmount = billDiscountValue;
  } else if (legacyDiscount > 0) {
    discountFixedAmount = legacyDiscount;
  }
  const discountInput =
    discountType === 'PERCENT'
      ? discountPercent > 0
        ? String(discountPercent)
        : ''
      : discountFixedAmount > 0
        ? String(discountFixedAmount)
        : '';

  const serviceChargeAmount = readApiNumber(
    order.serviceChargeAmount ?? order.serviceCharge,
  );
  const serviceChargeTypeRaw = readApiString(
    order.serviceChargeType,
  ).toUpperCase();
  const serviceChargeEnabled = serviceChargeAmount > 0;
  const serviceChargeType =
    serviceChargeTypeRaw === 'FIXED' ? 'FIXED' : 'PERCENTAGE';
  const serviceChargeValue = readApiNumber(
    order.serviceChargeValue ?? serviceChargeAmount,
  );

  const extraCharges = getOrderExtraCharges(order);

  const {
    selectedCustomer,
    deliveryCustomerName: customerName,
    deliveryCustomerMobile: customerMobile,
    deliveryAddress: customerAddress,
  } = resolveOrderCustomerDetails(order, customers);

  const tableId = resolveTableIdFromOrder(order, tables);
  const waiter = asRecord(order.waiter);
  const waiterId =
    readApiString(waiter?.id) || readApiString(order.waiterUserId);

  const restoredItems = toRestoredOrderItems(order);

  let label = invoiceId || `Order ${orderId.slice(-4)}`;
  if (orderType === 'DINEIN' && tableId) {
    const tableName = tables.find((t) => t.id === tableId)?.name ?? tableId;
    label = `Table ${tableName}`;
  }

  return {
    id: `draft-server-${orderId}`,
    backendOrderId: orderId,
    invoiceId: invoiceId || undefined,
    idempotencyKey:
      readApiString(order.idempotencyKey) || createIdempotencyKey(),
    label,
    orderType,
    selectedTable: tableId,
    selectedWaiterId: waiterId,
    selectedCustomer,
    deliveryCustomerName: customerName,
    deliveryCustomerMobile: customerMobile,
    deliveryAddress: customerAddress,
    orderItems: restoredItems,
    discountType,
    discountPercent,
    discountFixedAmount,
    discountInput,
    discountReason: readApiString(order.remarks),
    extraCharges,
    serviceChargeEnabled,
    serviceChargeType,
    serviceChargeValue,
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

const mergeEnsurePosCustomerIntoState = async (
  accessToken: string,
  workingState: POSState,
): Promise<POSState | null> => {
  if (workingState.orderType === 'DINEIN') return workingState;

  const result = await ensurePosCustomerForOrder(accessToken, {
    orderType: workingState.orderType,
    selectedCustomer: workingState.selectedCustomer,
    deliveryCustomerName: workingState.deliveryCustomerName,
    deliveryCustomerMobile: workingState.deliveryCustomerMobile,
    deliveryAddress: workingState.deliveryAddress,
    customers: workingState.customers,
  });

  if (!result.ok) {
    toast.error(result.message);
    return null;
  }

  return {
    ...workingState,
    selectedCustomer: result.selectedCustomer,
    customers: result.customers,
    deliveryCustomerName: result.deliveryCustomerName,
    deliveryCustomerMobile: result.deliveryCustomerMobile,
    deliveryAddress: result.deliveryAddress,
  };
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

  const didFetchOpenOrdersRef = useRef(false);
  /** Set synchronously when order is created so pay() cannot miss `backendOrderId` before React re-renders. */
  const currentOrderIdRef = useRef('');
  const hasLoadedLocalStorageRef = useRef(false);
  usePOSBootstrapData(dispatch);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem('snapserve_pos_local_orders');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          Array.isArray(parsed.localDrafts) &&
          parsed.localDrafts.length > 0
        ) {
          const activeDraft =
            parsed.localDrafts.find(
              (o: ActiveDraftOrder) => o.id === parsed.activeOrderId,
            ) || parsed.localDrafts[0];
          dispatch({
            type: 'PATCH',
            payload: {
              activeOrders: parsed.localDrafts,
              activeOrderId: activeDraft.id,
              ...draftToWorkspacePatch(activeDraft),
            },
          });
        }
      }
    } catch (error) {
      console.error('Failed to load local drafts:', error);
    } finally {
      hasLoadedLocalStorageRef.current = true;
    }
  }, []);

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
    if (!hasLoadedLocalStorageRef.current) return;

    const netTotal = derived.total;
    const currentActive = state.activeOrders.find(
      (o) => o.id === state.activeOrderId,
    );
    const updatedOrders = state.activeOrders.map((order) =>
      order.id === state.activeOrderId && currentActive
        ? snapshotActiveDraftOrder(order, state, netTotal)
        : order,
    );

    const localDrafts = updatedOrders.filter(
      (order) => !order.backendOrderId?.trim() && order.orderItems.length > 0,
    );

    if (localDrafts.length > 0) {
      localStorage.setItem(
        'snapserve_pos_local_orders',
        JSON.stringify({
          localDrafts,
          activeOrderId: state.activeOrderId,
        }),
      );
    } else {
      localStorage.removeItem('snapserve_pos_local_orders');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- individual state fields are listed; adding `state` object would cause infinite re-renders
  }, [
    state.isHydrated,
    state.activeOrderId,
    state.activeOrders,
    state.orderItems,
    state.orderType,
    state.selectedTable,
    state.selectedWaiterId,
    state.selectedCustomer,
    state.deliveryCustomerName,
    state.deliveryCustomerMobile,
    state.deliveryAddress,
    state.discountType,
    state.discountPercent,
    state.discountFixedAmount,
    state.discountInput,
    state.discountReason,
    state.extraCharges,
    derived.total,
  ]);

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
            ...draftToWorkspacePatch(activeDraft),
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
      const {
        selectedCustomer,
        deliveryCustomerName: customerName,
        deliveryCustomerMobile: customerMobile,
        deliveryAddress,
      } = resolveOrderCustomerDetails(openOrder, state.customers);
      const restoredWaiterId = getStringFromKeys(openOrder, [
        'waiterUserId',
        'waiter_user_id',
        'waiterId',
        'waiter_id',
      ]);

      const billDiscountValue = readApiNumber(openOrder.billDiscountValue);
      const discountFixedAmount =
        billDiscountValue > 0
          ? billDiscountValue
          : readApiNumber(openOrder.discount);
      const discountType: DiscountType = 'AMOUNT';
      const discountPercent = 0;
      const discountInput =
        discountFixedAmount > 0 ? String(discountFixedAmount) : '';
      const serviceChargeAmount = readApiNumber(
        openOrder.serviceChargeAmount ?? openOrder.serviceCharge,
      );
      const serviceChargeEnabled = serviceChargeAmount > 0;
      const serviceChargeType = 'FIXED' as const;
      const serviceChargeValue = serviceChargeAmount;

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
        serviceChargeEnabled,
        serviceChargeType,
        serviceChargeValue,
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
          ...draftToWorkspacePatch(restoredDraft),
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
    workingState: POSState = state,
  ) => {
    const session = getAuthSession();
    const submittedDraftId = workingState.activeOrderId;
    const submittedOrderItems = customItems ?? workingState.orderItems;
    const submittedOrderType = workingState.orderType;
    const submittedTable = workingState.selectedTable;
    const submittedWaiterId = workingState.selectedWaiterId;
    const submittedCustomer = workingState.selectedCustomer;
    const submittedDeliveryCustomerName = workingState.deliveryCustomerName;
    const submittedDeliveryCustomerMobile = workingState.deliveryCustomerMobile;
    const submittedDeliveryAddress = workingState.deliveryAddress;
    const submittedDiscountType = workingState.discountType;
    const submittedDiscountPercent = workingState.discountPercent;
    const submittedDiscountFixedAmount = workingState.discountFixedAmount;
    const submittedDiscountInput = workingState.discountInput;

    const submittingDraft =
      workingState.activeOrders.find(
        (order) => order.id === workingState.activeOrderId,
      ) ?? null;
    const resolvedBackendOrderId =
      customBackendOrderId?.trim() ||
      submittingDraft?.backendOrderId?.trim() ||
      currentOrderIdRef.current.trim() ||
      undefined;

    const currentOrderLabel = derived.activeOrder?.label?.trim() ?? '';
    const normalizedCurrentLabel = currentOrderLabel.toLowerCase();
    const hasDuplicateCurrentLabel = workingState.activeOrders.some(
      (order) =>
        order.id !== workingState.activeOrderId &&
        order.label.trim().toLowerCase() === normalizedCurrentLabel,
    );
    const label =
      workingState.orderType === 'DINEIN' && derived.selectedTableName
        ? `Table ${derived.selectedTableName}`
        : parseOrderLabelNumber(currentOrderLabel) > 0 &&
            !hasDuplicateCurrentLabel
          ? currentOrderLabel
          : getNextOrderLabel(workingState.activeOrders);

    const updatedOrders = workingState.activeOrders.map((order) =>
      order.id === workingState.activeOrderId
        ? {
            ...order,
            label,
            ...(resolvedBackendOrderId
              ? { backendOrderId: resolvedBackendOrderId }
              : {}),
            orderType: workingState.orderType,
            selectedTable: workingState.selectedTable,
            selectedWaiterId: workingState.selectedWaiterId,
            selectedCustomer: workingState.selectedCustomer,
            deliveryCustomerName: workingState.deliveryCustomerName,
            deliveryCustomerMobile: workingState.deliveryCustomerMobile,
            deliveryAddress: workingState.deliveryAddress,
            orderItems: submittedOrderItems,
            discountType: workingState.discountType,
            discountPercent: workingState.discountPercent,
            discountFixedAmount: workingState.discountFixedAmount,
            discountInput: workingState.discountInput,
            extraCharges: workingState.extraCharges,
            netAmount: derivePOSState(workingState).total,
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
        ...(workingState.customers !== state.customers
          ? { customers: workingState.customers }
          : {}),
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
      let submitState: POSState = {
        ...workingState,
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
        const resolvedSubmitState = await mergeEnsurePosCustomerIntoState(
          session.accessToken,
          submitState,
        );
        if (!resolvedSubmitState) return;
        submitState = resolvedSubmitState;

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

  const executeReceiptPrint = async (
    html: string,
    kind: 'bill' | 'kot',
  ): Promise<void> => {
    const trimmed = html.trim();
    if (!trimmed) {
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

      if (kind === 'kot' && kotPreviewPendingRef.current) {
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
      } else if (kind === 'bill' && billPreviewPendingRef.current) {
        const pending = billPreviewPendingRef.current;
        finalItems = pending.workingItems;
        finalBackendOrderId = pending.backendOrderId;
        billPreviewPendingRef.current = null;
      }

      openPrintWindow(trimmed, kind === 'kot' ? 'KOT' : 'Bill');
      kotPreviewPendingRef.current = null;
      billPreviewPendingRef.current = null;

      submitAndClearActiveOrder(finalItems, finalBackendOrderId);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to print receipt.',
      );
    } finally {
      window.setTimeout(() => setIsPrintingReceipt(false), 600);
    }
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
    setDeliveryCustomerMobile: (deliveryCustomerMobile: string) => {
      const normalizedMobile = deliveryCustomerMobile.trim().replace(/\D/g, '');
      if (!normalizedMobile) {
        dispatch({
          type: 'PATCH',
          payload: { deliveryCustomerMobile, selectedCustomer: null },
        });
        return;
      }

      const matchedCustomer = findPosCustomerByMobile(
        state.customers,
        normalizedMobile,
      );
      if (matchedCustomer) {
        dispatch({
          type: 'PATCH',
          payload: {
            deliveryCustomerMobile: matchedCustomer.mobileNumber,
            deliveryCustomerName:
              state.deliveryCustomerName.trim() || matchedCustomer.name,
            deliveryAddress:
              state.deliveryAddress.trim() || matchedCustomer.address || '',
            selectedCustomer: matchedCustomer,
          },
        });
        return;
      }

      dispatch({
        type: 'PATCH',
        payload: { deliveryCustomerMobile, selectedCustomer: null },
      });
    },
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
      if (!hasKotEligibleItems(state.orderItems)) {
        toast.error('No kitchen (KOT) items in this order.');
        return;
      }

      const resolvedState = await mergeEnsurePosCustomerIntoState(
        session.accessToken,
        state,
      );
      if (!resolvedState) return;

      if (resolvedState !== state) {
        dispatch({
          type: 'PATCH',
          payload: {
            selectedCustomer: resolvedState.selectedCustomer,
            customers: resolvedState.customers,
            deliveryCustomerName: resolvedState.deliveryCustomerName,
            deliveryCustomerMobile: resolvedState.deliveryCustomerMobile,
            deliveryAddress: resolvedState.deliveryAddress,
          },
        });
      }

      const activeDraft =
        resolvedState.activeOrders.find(
          (order) => order.id === resolvedState.activeOrderId,
        ) ?? null;
      let backendOrderId =
        activeDraft?.backendOrderId?.trim() || currentOrderIdRef.current.trim();
      let workingItems = resolvedState.orderItems;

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
              resolvedState,
              derivePOSState(resolvedState),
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
                backendOrderId ||
                resolvedState.activeOrderId ||
                `local-${Date.now()}`;
              workingItems = resolvedState.orderItems;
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
          resolvedState,
          derivePOSState(resolvedState),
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
        await executeReceiptPrint(html, 'kot');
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

      const resolvedState = await mergeEnsurePosCustomerIntoState(
        session.accessToken,
        state,
      );
      if (!resolvedState) return;

      if (resolvedState !== state) {
        dispatch({
          type: 'PATCH',
          payload: {
            selectedCustomer: resolvedState.selectedCustomer,
            customers: resolvedState.customers,
            deliveryCustomerName: resolvedState.deliveryCustomerName,
            deliveryCustomerMobile: resolvedState.deliveryCustomerMobile,
            deliveryAddress: resolvedState.deliveryAddress,
          },
        });
      }

      const activeDraft =
        resolvedState.activeOrders.find(
          (order) => order.id === resolvedState.activeOrderId,
        ) ?? null;
      let backendOrderId =
        activeDraft?.backendOrderId?.trim() || currentOrderIdRef.current.trim();
      let workingItems = resolvedState.orderItems;

      dispatch({ type: 'PATCH', payload: { isSubmitting: true } });
      try {
        clearPosBillPrintCache();

        try {
          const draft = await ensureDraftOrder(
            session.accessToken,
            resolvedState,
            derivePOSState(resolvedState),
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
              backendOrderId ||
              resolvedState.activeOrderId ||
              `local-${Date.now()}`;
            workingItems = resolvedState.orderItems;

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
          resolvedState,
          derivePOSState(resolvedState),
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

        await executeReceiptPrint(html, 'bill');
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
                orderItems:
                  remapped.orderItems.length > 0
                    ? remapped.orderItems
                    : target.orderItems,
                ...mergeDraftCustomerDetails(remapped, target),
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
    saveCurrentAsDraftAndClear: async () => {
      if (state.orderItems.length === 0)
        return toast.error('Add items before submitting draft.');

      const session = getAuthSession();
      if (!session?.accessToken) {
        return toast.error('Session expired. Please sign in again.');
      }

      const resolvedState = await mergeEnsurePosCustomerIntoState(
        session.accessToken,
        state,
      );
      if (!resolvedState) return;

      submitAndClearActiveOrder(undefined, undefined, resolvedState);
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
      const activeDraft =
        state.activeOrders.find((order) => order.id === state.activeOrderId) ??
        null;
      const backendOrderId = activeDraft?.backendOrderId?.trim() ?? '';
      const tableName =
        state.tables.find((table) => table.id === tableId)?.name ?? tableId;
      const waiterUserId =
        state.selectedWaiterId.trim() || activeDraft?.selectedWaiterId?.trim();

      const updatedDraft: ActiveDraftOrder | null = activeDraft
        ? {
            ...activeDraft,
            orderType: 'DINEIN',
            selectedTable: tableId,
            selectedWaiterId: waiterUserId || activeDraft.selectedWaiterId,
            label: activeDraft.label.trim() || `Table ${tableName}`,
          }
        : null;

      dispatch({
        type: 'PATCH',
        payload: {
          selectedTable: tableId,
          isTableModalOpen: false,
          orderType: 'DINEIN',
          ...(updatedDraft
            ? {
                activeOrders: state.activeOrders.map((order) =>
                  order.id === state.activeOrderId ? updatedDraft : order,
                ),
              }
            : {}),
        },
      });

      if (backendOrderId) {
        const session = getAuthSession();
        if (!session?.accessToken) {
          toast.error('Session expired. Please sign in again.');
          return;
        }
        try {
          let workingState: POSState = {
            ...state,
            selectedTable: tableId,
            orderType: 'DINEIN',
            selectedWaiterId: waiterUserId || state.selectedWaiterId,
            ...(updatedDraft
              ? {
                  activeOrders: state.activeOrders.map((order) =>
                    order.id === state.activeOrderId ? updatedDraft : order,
                  ),
                }
              : {}),
          };

          if (
            workingState.orderItems.length === 0 &&
            activeDraft?.orderItems.length
          ) {
            workingState = {
              ...workingState,
              ...draftToWorkspacePatch({
                ...activeDraft,
                orderType: 'DINEIN',
                selectedTable: tableId,
                selectedWaiterId: waiterUserId || activeDraft.selectedWaiterId,
              }),
            };
          }

          if (workingState.orderItems.length === 0) {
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
              workingState = {
                ...workingState,
                ...draftToWorkspacePatch({
                  ...remapped,
                  id: activeDraft?.id ?? workingState.activeOrderId,
                  orderType: 'DINEIN',
                  selectedTable: tableId,
                  selectedWaiterId: waiterUserId || remapped.selectedWaiterId,
                }),
              };
            }
          }

          if (workingState.orderItems.length === 0) {
            toast.error(
              'Cannot assign table: this order has no items to sync with the server.',
            );
            return;
          }

          const draft = await ensureDraftOrder(
            session.accessToken,
            workingState,
            derivePOSState(workingState),
            getSessionUserId(),
            backendOrderId,
          );

          dispatch({
            type: 'UPDATE_PARKED_DRAFT',
            payload: {
              draftId: state.activeOrderId,
              backendOrderId: draft.orderId,
              orderItems: draft.orderItems,
              ...(draft.idempotencyKey
                ? { idempotencyKey: draft.idempotencyKey }
                : {}),
            },
          });

          toast.success(`Table ${tableName} assigned to order.`);
        } catch (error) {
          toast.error(
            error instanceof Error
              ? error.message
              : 'Failed to assign table to order.',
          );
        }
        return;
      }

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

      let saleState = state;
      if (state.orderType === 'TAKEAWAY' || state.orderType === 'DELIVERY') {
        const resolvedState = await mergeEnsurePosCustomerIntoState(
          session.accessToken,
          state,
        );
        if (!resolvedState) return;
        saleState = resolvedState;
      }

      if (hasOutstandingBalance && !saleState.selectedCustomer) {
        dispatch({ type: 'PATCH', payload: { isCustomerModalOpen: true } });
        return toast.error('Select a customer for credit payment.');
      }
      if (!derived.resolvedRegisterId)
        return toast.error(
          'Cashier must select a register before creating orders.',
        );

      if (saleState !== state) {
        dispatch({
          type: 'PATCH',
          payload: {
            selectedCustomer: saleState.selectedCustomer,
            customers: saleState.customers,
            deliveryCustomerName: saleState.deliveryCustomerName,
            deliveryCustomerMobile: saleState.deliveryCustomerMobile,
            deliveryAddress: saleState.deliveryAddress,
          },
        });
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
        const isCreditSale = derived.total - totalPaid > 0.01;
        const existingBackendOrderId =
          saleState.activeOrders
            .find((order) => order.id === saleState.activeOrderId)
            ?.backendOrderId?.trim() || currentOrderIdRef.current.trim();
        const orderResponse = await finalizeSaleOrder(
          orderAccessToken,
          saleState,
          derivePOSState(saleState),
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
              openPrintWindow(billHtml, 'Bill');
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
