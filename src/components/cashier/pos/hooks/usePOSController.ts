import { useSidebar } from '@/context/SidebarContext';
import { getAuthSession, saveAuthSession, selectRegister } from '@/lib/auth';
import { createCustomer } from '@/lib/customers';
import { formatLkr, formatPaymentMethodCode } from '@/lib/format';
import { consumePublicOrderPosImport } from '@/lib/public-orders';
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
  hasKotPrintedHistory,
  migrateKotPrintedRecord,
  saveKotPrintedRecord,
} from '../domain/kot-print-storage';
import {
  loadOrderDescription,
  saveOrderDescription,
} from '../domain/order-descriptions';
import { PrintOrderApiError } from '@/lib/print/print-order-api';
import { printOrderKOT } from '@/lib/print/print-order-api';
import {
  getOpenOrderByTable,
  fetchCurrentAccountOrders,
  fetchOrderById,
  createClearedOrder,
} from '@/lib/sales/api';
import {
  attachPublicBillLink,
  buildPosBillWhatsAppMessage,
  openWhatsAppShare,
  type PosBillShareSnapshot,
} from '@/lib/whatsapp/pos-bill-share';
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
  updateOrderItemPrice,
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
import { buildClearedOrderPayload } from '../domain/pos.payload';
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
  netAmount: netTotal,
});

const draftToWorkspacePatch = (
  draft: ActiveDraftOrder,
  searchQuery: string,
): Partial<POSState> => ({
  orderType: draft.orderType,
  selectedTable: draft.selectedTable,
  selectedWaiterId: draft.selectedWaiterId,
  selectedCustomer: draft.selectedCustomer,
  deliveryCustomerName: draft.deliveryCustomerName,
  deliveryCustomerMobile: draft.deliveryCustomerMobile,
  deliveryAddress: draft.deliveryAddress,
  deliveryZoneId: draft.deliveryZoneId ?? '',
  deliveryZoneName: draft.deliveryZoneName ?? '',
  deliveryChargeAmount: draft.deliveryChargeAmount ?? 0,
  includeDeliveryChargeInSale: draft.includeDeliveryChargeInSale ?? true,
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
  searchQuery,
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
        // API returns total line discount; keep as amount × 1 so restored totals match.
        itemDiscountAmount: Math.max(0, lineDiscount),
        itemDiscountQuantity: lineDiscount > 0 ? 1 : undefined,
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
    description: loadOrderDescription(orderId) || undefined,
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
    deliveryZoneId: readApiString(order.deliveryZoneId),
    deliveryZoneName: readApiString(order.deliveryZoneName),
    deliveryChargeAmount: readApiNumber(order.deliveryChargeAmount),
    includeDeliveryChargeInSale:
      order.includeDeliveryChargeInSale === false ? false : true,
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

const findEmptyWorkingDraft = (
  orders: ActiveDraftOrder[],
): ActiveDraftOrder | undefined =>
  orders.find(
    (order) => order.orderItems.length === 0 && !order.backendOrderId?.trim(),
  );

const buildActiveOrdersWithWorkingDraft = (
  pendingOrders: ActiveDraftOrder[],
): { orders: ActiveDraftOrder[]; emptyDraft: ActiveDraftOrder } => {
  let orders = normalizeOrderLabels(pendingOrders);
  let emptyDraft = findEmptyWorkingDraft(orders);
  if (!emptyDraft) {
    emptyDraft = createFreshDraft(
      getNextOrderLabel(orders.length > 0 ? orders : []),
    );
    orders = [...orders, emptyDraft];
  }
  return { orders, emptyDraft };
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
  const [prePaymentBillModal, setPrePaymentBillModal] = useState<{
    isOpen: boolean;
    orderId: string;
    customerName: string;
    customerMobile: string;
    billHtml: string;
    shareSnapshot: PosBillShareSnapshot | null;
  }>({
    isOpen: false,
    orderId: '',
    customerName: '',
    customerMobile: '',
    billHtml: '',
    shareSnapshot: null,
  });
  const [postPaymentBillModal, setPostPaymentBillModal] = useState<{
    isOpen: boolean;
    orderId: string;
    customerName: string;
    customerMobile: string;
    billHtml: string;
    shareSnapshot: PosBillShareSnapshot | null;
  }>({
    isOpen: false,
    orderId: '',
    customerName: '',
    customerMobile: '',
    billHtml: '',
    shareSnapshot: null,
  });

  const closePrePaymentBillModal = useCallback(() => {
    setPrePaymentBillModal({
      isOpen: false,
      orderId: '',
      customerName: '',
      customerMobile: '',
      billHtml: '',
      shareSnapshot: null,
    });
  }, []);

  const closePostPaymentBillModal = useCallback(() => {
    setPostPaymentBillModal({
      isOpen: false,
      orderId: '',
      customerName: '',
      customerMobile: '',
      billHtml: '',
      shareSnapshot: null,
    });
  }, []);

  const sendSoftCopyBill = useCallback(
    async (orderId: string, phone: string) => {
      const snapshot = postPaymentBillModal.shareSnapshot;
      if (!snapshot || snapshot.orderId !== orderId) {
        throw new Error('Bill details are no longer available. Try again.');
      }

      const origin =
        typeof window !== 'undefined' ? window.location.origin : undefined;

      openWhatsAppShare(
        phone,
        buildPosBillWhatsAppMessage(snapshot, {
          origin,
          includeBillLink: false,
        }),
      );
      toast.success('Bill sent successfully via WhatsApp.');
    },
    [postPaymentBillModal.shareSnapshot],
  );

  const sendSoftCopyBillPrePayment = useCallback(
    async (orderId: string, phone: string) => {
      const snapshot = prePaymentBillModal.shareSnapshot;
      if (!snapshot || snapshot.orderId !== orderId) {
        throw new Error('Bill details are no longer available. Try again.');
      }

      const origin =
        typeof window !== 'undefined' ? window.location.origin : undefined;

      openWhatsAppShare(
        phone,
        buildPosBillWhatsAppMessage(snapshot, {
          origin,
          includeBillLink: false,
        }),
      );
      toast.success('Bill sent successfully via WhatsApp.');
      closePrePaymentBillModal();
    },
    [prePaymentBillModal.shareSnapshot, closePrePaymentBillModal],
  );

  const printHardCopyPostPayment = useCallback(() => {
    if (postPaymentBillModal.billHtml.trim()) {
      openPrintWindow(postPaymentBillModal.billHtml, 'Bill');
    }
  }, [postPaymentBillModal.billHtml]);

  const printHardCopyPrePayment = useCallback(() => {
    if (prePaymentBillModal.billHtml.trim()) {
      openPrintWindow(prePaymentBillModal.billHtml, 'Bill');
      closePrePaymentBillModal();
    }
  }, [prePaymentBillModal.billHtml, closePrePaymentBillModal]);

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
  /** Backend order ids cleared after KOT — keep them off the POS pending list. */
  const clearedBackendOrderIdsRef = useRef<Set<string>>(new Set());
  /** Set synchronously when order is created so pay() cannot miss `backendOrderId` before React re-renders. */
  const currentOrderIdRef = useRef('');
  const stateRef = useRef(state);
  usePOSBootstrapData(dispatch);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    return () => {
      closeMobileSidebar();
    };
  }, [closeMobileSidebar]);

  const derived = useMemo(() => derivePOSState(state), [state]);

  const loadPendingOrders = useCallback(
    async (options?: {
      preferEmptyWorkingDraft?: boolean;
      activeOrderId?: string;
      backendOrderId?: string;
    }) => {
      const session = getAuthSession();
      if (!session?.accessToken) return;

      const serverRows = await fetchCurrentAccountOrders(session.accessToken, {
        pending: true,
      });
      const mappedDrafts = serverRows
        .map((order) =>
          mapServerOrderToDraft(order, state.tables, state.customers),
        )
        .filter((draft) => {
          const id = draft.backendOrderId?.trim();
          return !id || !clearedBackendOrderIdsRef.current.has(id);
        });
      const { orders: ordersWithWorkingDraft, emptyDraft } =
        buildActiveOrdersWithWorkingDraft(mappedDrafts);

      const backendOrderId = options?.backendOrderId?.trim();
      const backendMatch = backendOrderId
        ? ordersWithWorkingDraft.find(
            (order) => order.backendOrderId?.trim() === backendOrderId,
          )
        : undefined;

      let nextOrders = ordersWithWorkingDraft;
      let nextActiveOrderId = emptyDraft.id;

      if (options?.preferEmptyWorkingDraft) {
        nextActiveOrderId = emptyDraft.id;
      } else if (backendMatch) {
        nextActiveOrderId = backendMatch.id;
      } else if (
        options?.activeOrderId &&
        nextOrders.some((order) => order.id === options.activeOrderId)
      ) {
        nextActiveOrderId = options.activeOrderId;
      } else if (backendOrderId) {
        const { activeOrders, activeOrderId } = stateRef.current;
        const currentDraft =
          activeOrders.find((order) => order.id === activeOrderId) ?? null;
        if (currentDraft && currentDraft.orderItems.length > 0) {
          const preserved = {
            ...currentDraft,
            backendOrderId: currentDraft.backendOrderId || backendOrderId,
          };
          if (
            !nextOrders.some(
              (order) =>
                order.id === preserved.id ||
                order.backendOrderId?.trim() === backendOrderId,
            )
          ) {
            nextOrders = [preserved, ...nextOrders];
          }
          nextActiveOrderId = preserved.id;
        }
      }

      const activeDraft =
        nextOrders.find((order) => order.id === nextActiveOrderId) ??
        emptyDraft;

      currentOrderIdRef.current = activeDraft.backendOrderId?.trim() ?? '';

      dispatch({
        type: 'PATCH',
        payload: {
          activeOrders: nextOrders,
          activeOrderId: nextActiveOrderId,
          ...draftToWorkspacePatch(activeDraft, stateRef.current.searchQuery),
          finalizeState: 'DRAFT',
        },
      });
    },
    [state.tables, state.customers],
  );

  useEffect(() => {
    const active = state.activeOrders.find(
      (order) => order.id === state.activeOrderId,
    );
    currentOrderIdRef.current = active?.backendOrderId?.trim() ?? '';
  }, [state.activeOrders, state.activeOrderId]);

  useEffect(() => {
    if (!state.isHydrated) return;
    dispatch({ type: 'SYNC_ACTIVE_DRAFT' });
  }, [
    state.isHydrated,
    state.activeOrderId,
    state.orderItems,
    state.orderType,
    state.selectedTable,
    state.selectedWaiterId,
    state.selectedCustomer,
    state.deliveryCustomerName,
    state.deliveryCustomerMobile,
    state.deliveryAddress,
    state.deliveryZoneId,
    state.deliveryZoneName,
    state.deliveryChargeAmount,
    state.includeDeliveryChargeInSale,
    state.discountType,
    state.discountPercent,
    state.discountFixedAmount,
    state.discountInput,
    state.discountReason,
    state.extraCharges,
    state.serviceChargeEnabled,
    state.serviceChargeType,
    state.serviceChargeValue,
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
      void (async () => {
        try {
          let selectedCustomer: CustomerChoice | null = null;
          let customers = state.customers;

          try {
            const resolved = await resolvePosCustomerByMobile(
              session.accessToken,
              state.customers,
              pendingImport.customerName,
              pendingImport.customerMobile,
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
            ...createFreshDraft(pendingImport.label),
            orderType: pendingImport.orderType,
            selectedCustomer,
            deliveryCustomerName: pendingImport.customerName,
            deliveryCustomerMobile: pendingImport.customerMobile,
            deliveryAddress: pendingImport.deliveryAddress,
            orderItems: pendingImport.orderItems,
            discountReason: pendingImport.remarks
              ? `Public order: ${pendingImport.remarks}`
              : '',
            publicOrderId: pendingImport.publicOrderId,
          };

          const importWorkingState: POSState = {
            ...state,
            customers,
            orderType: pendingImport.orderType,
            selectedTable: '',
            selectedWaiterId: '',
            selectedCustomer,
            deliveryCustomerName: pendingImport.customerName,
            deliveryCustomerMobile: pendingImport.customerMobile,
            deliveryAddress: pendingImport.deliveryAddress,
            orderItems: pendingImport.orderItems,
            discountType: 'PERCENT',
            discountPercent: 0,
            discountFixedAmount: 0,
            discountInput: '',
            discountReason: importDraft.discountReason,
            extraCharges: [],
            activeOrders: [importDraft],
            activeOrderId: importDraft.id,
          };

          const resolvedState = await mergeEnsurePosCustomerIntoState(
            session.accessToken,
            importWorkingState,
          );
          if (!resolvedState) return;

          await ensureDraftOrder(
            session.accessToken,
            resolvedState,
            derivePOSState(resolvedState),
            getSessionUserId(),
          );
          await loadPendingOrders({ preferEmptyWorkingDraft: true });
          toast.success('Public order submitted.');
        } catch (error) {
          toast.error(
            error instanceof Error
              ? error.message
              : 'Failed to import public order.',
          );
        }
      })();
      return;
    }

    void loadPendingOrders({ preferEmptyWorkingDraft: true }).catch((error) => {
      console.error('Failed to load pending orders:', error);
      toast.error(
        error instanceof Error
          ? error.message
          : 'Failed to load pending orders.',
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional single-run bootstrap
  }, [
    state.isHydrated,
    state.isTablesLoading,
    state.isCustomersLoading,
    state.tables,
    state.customers,
    loadPendingOrders,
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
          ...draftToWorkspacePatch(restoredDraft, stateRef.current.searchQuery),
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

  const submitActiveOrderToBackend = useCallback(
    async (
      workingState: POSState = state,
      description?: string,
    ): Promise<boolean> => {
      if (workingState.orderItems.length === 0) {
        toast.error('Add items before submitting.');
        return false;
      }

      const session = getAuthSession();
      if (!session?.accessToken) {
        toast.error('Session expired. Please sign in again.');
        return false;
      }

      dispatch({ type: 'PATCH', payload: { isSubmitting: true } });
      try {
        const submitState = await mergeEnsurePosCustomerIntoState(
          session.accessToken,
          workingState,
        );
        if (!submitState) return false;

        const activeDraft =
          submitState.activeOrders.find(
            (order) => order.id === submitState.activeOrderId,
          ) ?? null;
        const existingId = activeDraft?.backendOrderId?.trim() || '';
        const priorKotOrderId = existingId || currentOrderIdRef.current.trim();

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
        if (description !== undefined) {
          saveOrderDescription(draft.orderId, description);
        }

        currentOrderIdRef.current = draft.orderId;
        await loadPendingOrders({ preferEmptyWorkingDraft: true });
        toast.success('Order submitted.');
        return true;
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Could not submit order.',
        );
        return false;
      } finally {
        dispatch({ type: 'PATCH', payload: { isSubmitting: false } });
      }
    },
    [state, loadPendingOrders],
  );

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
    let kotStayBackendOrderId = '';
    try {
      if (kind === 'kot' && kotPreviewPendingRef.current) {
        const pending = kotPreviewPendingRef.current;
        kotStayBackendOrderId = pending.backendOrderId.trim();
        const canSyncToServer =
          !pending.serverSyncSkipped &&
          pending.lineIds.length > 0 &&
          !pending.backendOrderId.startsWith('local-');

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
        billPreviewPendingRef.current = null;
      }

      openPrintWindow(trimmed, kind === 'kot' ? 'KOT' : 'Bill');
      kotPreviewPendingRef.current = null;
      billPreviewPendingRef.current = null;

      if (kind === 'kot') {
        await loadPendingOrders({
          backendOrderId:
            kotStayBackendOrderId ||
            currentOrderIdRef.current.trim() ||
            undefined,
        });
      } else {
        await loadPendingOrders({ preferEmptyWorkingDraft: true });
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to print receipt.',
      );
    } finally {
      window.setTimeout(() => setIsPrintingReceipt(false), 600);
    }
  };

  const clearPosSearchAfterAdd = () => {
    if (!state.searchQuery) return;
    dispatch({ type: 'PATCH', payload: { searchQuery: '' } });
  };

  const handlers = {
    setSelectedCategory: (selectedCategory: string) =>
      dispatch({ type: 'PATCH', payload: { selectedCategory } }),
    setOrderType: (orderType: typeof state.orderType) => {
      if (orderType === 'DELIVERY') {
        dispatch({ type: 'PATCH', payload: { orderType } });
        return;
      }
      dispatch({
        type: 'PATCH',
        payload: {
          orderType,
          deliveryZoneId: '',
          deliveryZoneName: '',
          deliveryChargeAmount: 0,
          includeDeliveryChargeInSale: true,
          deliveryAddress: '',
        },
      });
    },
    setDeliveryZoneId: (deliveryZoneId: string) => {
      const zone =
        state.deliveryZones.find((entry) => entry.id === deliveryZoneId) ??
        null;
      dispatch({
        type: 'PATCH',
        payload: {
          deliveryZoneId: zone?.id ?? '',
          deliveryZoneName: zone?.name ?? '',
          deliveryChargeAmount: zone?.deliveryAmount ?? 0,
          // Use zone name in place of free-text delivery address.
          deliveryAddress: zone?.name ?? '',
        },
      });
    },
    setIncludeDeliveryChargeInSale: (includeDeliveryChargeInSale: boolean) =>
      dispatch({ type: 'PATCH', payload: { includeDeliveryChargeInSale } }),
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
    openPaymentModal: () => {
      if (state.orderType === 'DELIVERY' && !state.deliveryZoneId.trim()) {
        toast.error('Select a delivery zone before payment.');
        return;
      }
      dispatch({ type: 'PATCH', payload: { isPaymentModalOpen: true } });
    },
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
            isRunningOrder: hasKotPrintedHistory(backendOrderId),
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

        // Hard copy: print straight away, same as the post-payment bill.
        if ((resolvedState.defaultBillPrintType ?? 'HARDCOPY') === 'HARDCOPY') {
          if (html.trim()) {
            openPrintWindow(html, 'Bill');
          } else {
            toast.error('Nothing to print.');
          }
          return;
        }

        const derivedState = derivePOSState(resolvedState);
        const snapshot = await attachPublicBillLink(session.accessToken, {
          billNumber: `ORD-${backendOrderId.slice(0, 8)}`,
          restaurantName: resolvedState.restaurantName || 'our restaurant',
          orderSummaryLines: resolvedState.orderItems.map(
            (item) =>
              `${item.name}${item.variantName ? ` (${item.variantName})` : ''} x${item.quantity}`,
          ),
          totalAmount: derivedState.total,
          orderId: backendOrderId,
          customerPhone:
            resolvedState.selectedCustomer?.mobileNumber?.trim() ||
            resolvedState.deliveryCustomerMobile.trim(),
        });

        setPrePaymentBillModal({
          isOpen: true,
          orderId: backendOrderId,
          customerName:
            resolvedState.selectedCustomer?.name?.trim() ||
            resolvedState.deliveryCustomerName.trim(),
          customerMobile:
            resolvedState.selectedCustomer?.mobileNumber?.trim() ||
            resolvedState.deliveryCustomerMobile.trim(),
          billHtml: html,
          shareSnapshot: snapshot,
        });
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
    clearOrder: async () => {
      const activeDraft =
        state.activeOrders.find((order) => order.id === state.activeOrderId) ??
        null;
      const backendOrderId =
        activeDraft?.backendOrderId?.trim() || currentOrderIdRef.current.trim();
      const hasKotPrinted =
        state.orderItems.some((item) => item.kotPrinted) ||
        Boolean(backendOrderId && hasKotPrintedHistory(backendOrderId));
      const isServerOrder =
        Boolean(backendOrderId) && !backendOrderId.startsWith('local-');

      const applyLocalClear = (dropFromPos = false) => {
        // Unsaved drafts are reset in place, whether or not they have items.
        const isUnsavedDraft =
          !activeDraft || !activeDraft.backendOrderId?.trim();

        // Only forget KOT/description data once the order itself is gone;
        // a saved order left open keeps its note and print history.
        if (backendOrderId && dropFromPos) {
          clearKotPrintedRecord(backendOrderId);
          saveOrderDescription(backendOrderId, '');
        }
        currentOrderIdRef.current = '';

        if (isUnsavedDraft) {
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
              deliveryZoneId: '',
              deliveryZoneName: '',
              deliveryChargeAmount: 0,
              includeDeliveryChargeInSale: true,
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

        let updatedOrders = dropFromPos
          ? state.activeOrders.filter((order) => {
              if (activeDraft && order.id === activeDraft.id) return false;
              if (
                backendOrderId &&
                order.backendOrderId?.trim() === backendOrderId
              ) {
                return false;
              }
              return true;
            })
          : [...state.activeOrders];

        let emptyDraft = updatedOrders.find(
          (order) =>
            order.orderItems.length === 0 && !order.backendOrderId?.trim(),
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
      };

      // A submitted (server) order must be cleared on the server, with or
      // without a KOT, or it stays pending and reappears in the POS list.
      if (isServerOrder || (hasKotPrinted && state.orderItems.length > 0)) {
        const session = getAuthSession();
        if (!session?.accessToken) {
          toast.error('Session not found.');
          return;
        }

        dispatch({ type: 'PATCH', payload: { isSubmitting: true } });
        try {
          await createClearedOrder(
            session.accessToken,
            buildClearedOrderPayload(state, derivePOSState(state), {
              backendOrderId,
              cashierName: resolveCashierName(session),
            }),
          );
          if (backendOrderId) {
            clearedBackendOrderIdsRef.current.add(backendOrderId);
          }
          applyLocalClear(true);
          toast.success('Order cleared.');
        } catch (error) {
          toast.error(
            error instanceof Error
              ? error.message
              : 'Failed to save cleared order.',
          );
        } finally {
          dispatch({ type: 'PATCH', payload: { isSubmitting: false } });
        }
        return;
      }

      // Device-only (`local-`) orders have nothing on the server; drop them.
      applyLocalClear(Boolean(backendOrderId));
    },
    updateQty: (lineId: string, delta: number) =>
      dispatch({
        type: 'SET_ORDER_ITEMS',
        payload: updateOrderQty(state.orderItems, lineId, delta),
      }),
    updateItemPrice: (lineId: string, price: number) =>
      dispatch({
        type: 'SET_ORDER_ITEMS',
        payload: updateOrderItemPrice(state.orderItems, lineId, price),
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
        clearPosSearchAfterAdd();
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
        const catalogUnitPrice =
          (variant?.price ?? state.selectedMenuItem.price) +
          getAddonsUnitTotal(addons);
        const unitPrice =
          typeof config.unitPrice === 'number' &&
          Number.isFinite(config.unitPrice)
            ? Math.max(0, config.unitPrice)
            : catalogUnitPrice;
        const updatedItems = state.orderItems.map((item) => {
          if (item.lineId !== state.editingItemLineId) return item;
          return {
            ...item,
            variantId: variant?.id ?? item.variantId,
            variantName: variant?.name ?? item.variantName,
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
      clearPosSearchAfterAdd();
    },
    handleItemEditClick: (item: OrderItem) => {
      const catalogItem = state.menuItems.find(
        (menuItem) => menuItem.id === item.menuItemId,
      );
      dispatch({
        type: 'PATCH',
        payload: {
          selectedMenuItem: catalogItem ?? (item as MenuItem),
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
    saveCurrentAsDraftAndClear: async (description?: string) => {
      const session = getAuthSession();
      if (!session?.accessToken) {
        return toast.error('Session expired. Please sign in again.');
      }

      const resolvedState = await mergeEnsurePosCustomerIntoState(
        session.accessToken,
        state,
      );
      if (!resolvedState) return;

      await submitActiveOrderToBackend(resolvedState, description);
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
      discountQuantity?: number,
    ) => {
      if (lineIds.length === 0) return toast.error('Select at least one item.');
      if (!Number.isFinite(value) || value < 0)
        return toast.error('Enter a valid discount value.');
      if (discountTypeArg === 'PERCENT' && value > 100)
        return toast.error('Percentage discount cannot exceed 100%.');
      if (
        discountTypeArg === 'AMOUNT' &&
        discountQuantity !== undefined &&
        (!Number.isFinite(discountQuantity) || discountQuantity < 1)
      ) {
        return toast.error('Enter how many units get the fixed discount.');
      }

      dispatch({
        type: 'SET_ORDER_ITEMS',
        payload: applyItemDiscounts(
          state.orderItems,
          lineIds,
          discountTypeArg,
          value,
          discountQuantity,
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
    selectCustomer: (customer: typeof state.selectedCustomer) => {
      dispatch({
        type: 'PATCH',
        payload: {
          selectedCustomer: customer,
          deliveryCustomerName: customer?.name ?? state.deliveryCustomerName,
          deliveryCustomerMobile:
            customer?.mobileNumber ?? state.deliveryCustomerMobile,
          deliveryAddress:
            state.orderType === 'DELIVERY'
              ? state.deliveryZoneName.trim() || state.deliveryAddress
              : state.orderType === 'TAKEAWAY'
                ? ''
                : (customer?.address ?? state.deliveryAddress),
          isCustomerModalOpen: false,
        },
      });
    },
    clearCustomer: () => {
      dispatch({
        type: 'PATCH',
        payload: {
          selectedCustomer: null,
          deliveryCustomerName: '',
          deliveryCustomerMobile: '',
          deliveryAddress: '',
          customerSearch: '',
        },
      });
      dispatch({ type: 'SYNC_ACTIVE_DRAFT' });
    },
    createCustomer: async (nameInput: string, mobileInput: string) => {
      const name = nameInput.trim();
      const mobileRaw = mobileInput.trim();
      const mobileNumber = mobileRaw.replace(/\D/g, '');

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

      const deliveryAddressForOrder =
        state.orderType === 'DELIVERY'
          ? state.deliveryZoneName.trim() || state.deliveryAddress.trim()
          : state.deliveryAddress;

      // If this mobile already exists locally, update the order customer details
      // without creating a duplicate.
      const existingLocal = state.customers.find(
        (customer) => customer.mobileNumber.replace(/\D/g, '') === mobileNumber,
      );
      if (existingLocal) {
        dispatch({
          type: 'PATCH',
          payload: {
            selectedCustomer: {
              ...existingLocal,
              name,
            },
            deliveryCustomerName: name,
            deliveryCustomerMobile: existingLocal.mobileNumber || mobileNumber,
            deliveryAddress: deliveryAddressForOrder,
            isCustomerModalOpen: false,
            customerSearch: '',
          },
        });
        toast.success('Customer details updated.');
        return;
      }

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
            deliveryCustomerName: name,
            deliveryCustomerMobile: normalized.mobileNumber || mobileNumber,
            deliveryAddress: deliveryAddressForOrder,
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
              ...draftToWorkspacePatch(
                {
                  ...activeDraft,
                  orderType: 'DINEIN',
                  selectedTable: tableId,
                  selectedWaiterId:
                    waiterUserId || activeDraft.selectedWaiterId,
                },
                workingState.searchQuery,
              ),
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
                ...draftToWorkspacePatch(
                  {
                    ...remapped,
                    id: activeDraft?.id ?? workingState.activeOrderId,
                    orderType: 'DINEIN',
                    selectedTable: tableId,
                    selectedWaiterId: waiterUserId || remapped.selectedWaiterId,
                  },
                  workingState.searchQuery,
                ),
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
      if (state.orderType === 'DELIVERY' && !state.deliveryZoneId.trim()) {
        return toast.error('Select a delivery zone before completing payment.');
      }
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
          `Total paid cannot exceed ${formatLkr(derived.total)}.`,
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

        // Backend PATCH /orders/{id}/close is not used yet — order finalize via POST only.
        void isCreditSale;

        toast.success('Order placed successfully.');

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
          saleState.activeOrders
            .find((order) => order.id === saleState.activeOrderId)
            ?.backendOrderId?.trim() || currentOrderIdRef.current.trim();
        if (priorBackendOrderId) {
          clearKotPrintedRecord(priorBackendOrderId);
          saveOrderDescription(priorBackendOrderId, '');
        }
        if (resolvedOrderId) {
          clearKotPrintedRecord(resolvedOrderId);
          saveOrderDescription(resolvedOrderId, '');
        }

        const updatedSession = getAuthSession();
        const persistedId =
          updatedSession?.user?.registerId?.trim() ||
          updatedSession?.registerId?.trim() ||
          derived.resolvedRegisterId;
        currentOrderIdRef.current = '';

        // Unlock POS immediately so the next order can start while bill print
        // and pending-order sync continue in the background.
        const remainingOrders = saleState.activeOrders.filter(
          (order) => order.id !== saleState.activeOrderId,
        );
        const { orders: nextOrders, emptyDraft } =
          buildActiveOrdersWithWorkingDraft(remainingOrders);
        const nextSessionRegisterName =
          (persistedId
            ? state.registerCatalog
                .find((register) => register.id === persistedId)
                ?.name?.trim() ||
              updatedSession?.user?.register?.trim() ||
              persistedId
            : state.sessionRegisterName) || '';

        dispatch({
          type: 'PATCH',
          payload: {
            activeOrders: nextOrders,
            activeOrderId: emptyDraft.id,
            ...draftToWorkspacePatch(emptyDraft, state.searchQuery),
            sessionRegisterId: persistedId || state.sessionRegisterId,
            sessionRegisterName: nextSessionRegisterName,
            isPaymentModalOpen: false,
            isSubmitting: false,
            finalizeState: 'DRAFT',
          },
        });

        const saleDerived = derivePOSState(saleState);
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
                  amount: Math.max(saleDerived.total - totalPaid, 0),
                },
              ]
            : []),
        ];
        const cashierName = resolveCashierName(session);
        const tablesSnapshot = state.tables;
        const customersSnapshot = state.customers;

        void (async () => {
          if (resolvedOrderId) {
            try {
              const billHtml = await renderPosBillHtml(
                orderAccessToken,
                saleState,
                saleDerived,
                {
                  cashierName,
                  invoiceNumber: `ORD-${resolvedOrderId.slice(0, 8)}`,
                  payments: billPayments,
                },
              );

              const currentDefaultBillPrintType =
                saleState.defaultBillPrintType ?? 'HARDCOPY';

              if (currentDefaultBillPrintType === 'HARDCOPY') {
                if (billHtml.trim()) {
                  openPrintWindow(billHtml, 'Bill');
                }
              } else {
                const shareSnapshot = await attachPublicBillLink(
                  orderAccessToken,
                  {
                    billNumber: `ORD-${resolvedOrderId.slice(0, 8)}`,
                    restaurantName:
                      saleState.restaurantName || 'our restaurant',
                    orderSummaryLines: saleState.orderItems.map(
                      (item) =>
                        `${item.name}${item.variantName ? ` (${item.variantName})` : ''} x${item.quantity}`,
                    ),
                    totalAmount: saleDerived.total,
                    orderId: resolvedOrderId,
                    customerPhone:
                      saleState.selectedCustomer?.mobileNumber?.trim() ||
                      saleState.deliveryCustomerMobile.trim() ||
                      undefined,
                  },
                );
                setPostPaymentBillModal({
                  isOpen: true,
                  orderId: resolvedOrderId,
                  customerName:
                    saleState.selectedCustomer?.name?.trim() ||
                    saleState.deliveryCustomerName.trim(),
                  customerMobile:
                    saleState.selectedCustomer?.mobileNumber?.trim() ||
                    saleState.deliveryCustomerMobile.trim(),
                  billHtml,
                  shareSnapshot,
                });
              }
            } catch {
              /* Bill print/send is best-effort after payment */
            }
          }

          try {
            const latestSession = getAuthSession();
            if (!latestSession?.accessToken) return;

            const serverRows = await fetchCurrentAccountOrders(
              latestSession.accessToken,
              { pending: true },
            );
            const mappedDrafts = serverRows
              .map((order) =>
                mapServerOrderToDraft(order, tablesSnapshot, customersSnapshot),
              )
              .filter((draft) => {
                const backendId = draft.backendOrderId?.trim();
                return !backendId || backendId !== resolvedOrderId;
              });

            const current = stateRef.current;
            const active = current.activeOrders.find(
              (order) => order.id === current.activeOrderId,
            );
            const isLocalWorking =
              Boolean(active) && !active?.backendOrderId?.trim();

            if (isLocalWorking && active) {
              const preservedWorking: ActiveDraftOrder = {
                ...active,
                orderType: current.orderType,
                selectedTable: current.selectedTable,
                selectedWaiterId: current.selectedWaiterId,
                selectedCustomer: current.selectedCustomer,
                deliveryCustomerName: current.deliveryCustomerName,
                deliveryCustomerMobile: current.deliveryCustomerMobile,
                deliveryAddress: current.deliveryAddress,
                deliveryZoneId: current.deliveryZoneId,
                deliveryZoneName: current.deliveryZoneName,
                deliveryChargeAmount: current.deliveryChargeAmount,
                includeDeliveryChargeInSale:
                  current.includeDeliveryChargeInSale,
                orderItems: current.orderItems,
                discountType: current.discountType,
                discountPercent: current.discountPercent,
                discountFixedAmount: current.discountFixedAmount,
                discountInput: current.discountInput,
                discountReason: current.discountReason,
                extraCharges: current.extraCharges,
                serviceChargeEnabled: current.serviceChargeEnabled,
                serviceChargeType: current.serviceChargeType,
                serviceChargeValue: current.serviceChargeValue,
              };
              const otherLocalDrafts = current.activeOrders.filter(
                (order) =>
                  !order.backendOrderId?.trim() &&
                  order.id !== current.activeOrderId,
              );
              dispatch({
                type: 'PATCH',
                payload: {
                  activeOrders: normalizeOrderLabels([
                    ...mappedDrafts,
                    ...otherLocalDrafts,
                    preservedWorking,
                  ]),
                },
              });
              return;
            }

            const { orders: syncedOrders, emptyDraft: syncedEmpty } =
              buildActiveOrdersWithWorkingDraft(mappedDrafts);
            dispatch({
              type: 'PATCH',
              payload: {
                activeOrders: syncedOrders,
                activeOrderId: syncedEmpty.id,
                ...draftToWorkspacePatch(syncedEmpty, state.searchQuery),
              },
            });
          } catch (error) {
            console.error(
              'Failed to refresh pending orders after payment:',
              error,
            );
          }
        })();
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
    prePaymentBillModal,
    closePrePaymentBillModal,
    sendSoftCopyBillPrePayment,
    printHardCopyPrePayment,
    postPaymentBillModal,
    closePostPaymentBillModal,
    sendSoftCopyBill,
    printHardCopyPostPayment,
  };
};
