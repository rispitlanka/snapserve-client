import { useSidebar } from "@/context/SidebarContext";
import {
  getAuthSession,
  resolveSessionAfterRegisterSelection,
  saveAuthSession,
  selectRegister,
} from "@/lib/auth";
import { createCustomer } from "@/lib/customers";
import { loadPrintTemplate } from "@/lib/printing/api";
import { readPersistedPrintSettings } from "@/lib/printing/storage";
import { renderBillTemplatePreview, stripInjectedSnippetArtifacts } from "@/lib/printing/template-composer";
import { injectDataIntoTemplate } from "@/lib/printing/template-helpers";
import { closeOrderBill, createSaleOrder, getOpenOrderByTable } from "@/lib/sales/api";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import toast from "react-hot-toast";
import { addItemToOrder, createFreshDraft, updateOrderItemDetails, updateOrderQty } from "../domain/pos.actions";
import { getSessionUserId, normalizePosCustomers } from "../domain/pos.normalizers";
import { buildSalePayload } from "../domain/pos.payload";
import { posReducer } from "../state/pos.reducer";
import { derivePOSState, getSelectedVariant } from "../state/pos.selectors";
import {
  initialPOSState,
  orderTypeLabel,
  tableStatusClass,
  type ActiveDraftOrder,
  type DiscountType,
  type PaymentMethod,
  type SplitPaymentLine,
} from "../state/pos.types";
import type { MenuItem, OrderItem } from "../types";
import { usePOSBootstrapData } from "./usePOSBootstrapData";

const asRecord = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
};

const getStringFromKeys = (record: Record<string, unknown>, keys: string[]): string => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
};

const getNumberFromKeys = (record: Record<string, unknown>, keys: string[]): number => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return 0;
};

const ORDER_ID_KEYS = ["id", "saleOrderId", "sale_order_id", "orderId", "order_id", "invoiceId", "invoice_id"];

const getOrderIdFromRecord = (record: Record<string, unknown>): string => getStringFromKeys(record, ORDER_ID_KEYS);

const getTableIdFromOrder = (order: Record<string, unknown>): string => {
  const tableNode = asRecord(order.table);
  return getStringFromKeys(order, ["tableId", "table_id"]) || getStringFromKeys(tableNode ?? {}, ["id", "tableId", "table_id"]);
};

const resolveDraftOrderType = (order: Record<string, unknown>): "DINEIN" | "TAKEAWAY" | "DELIVERY" => {
  const raw = getStringFromKeys(order, ["saleType", "orderType", "type"]).toUpperCase();
  if (raw.includes("DINE")) return "DINEIN";
  if (raw.includes("DELIVERY") || raw.includes("ONLINE")) return "DELIVERY";
  return "TAKEAWAY";
};

const getOrderLineRecords = (order: Record<string, unknown>): Record<string, unknown>[] => {
  const roots = [order, asRecord(order.order), asRecord(order.data), asRecord(asRecord(order.data)?.order)].filter(
    (node): node is Record<string, unknown> => Boolean(node)
  );
  const lines: Record<string, unknown>[] = [];
  for (const root of roots) {
    for (const key of ["orderLines", "lines", "orderLineItems", "lineItems", "items"]) {
      const candidate = root[key];
      if (!Array.isArray(candidate)) continue;
      for (const row of candidate) {
        const parsed = asRecord(row);
        if (parsed) lines.push(parsed);
      }
      if (lines.length > 0) return lines;
    }
  }
  return lines;
};

const isOrderAlreadyClosedError = (error: unknown): boolean => {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return (
    message.includes("already closed") ||
    message.includes("order is closed") ||
    message.includes("not open") ||
    message.includes("cannot close")
  );
};

const toRestoredOrderItems = (order: Record<string, unknown>): OrderItem[] => {
  const lineRows = getOrderLineRecords(order);
  return lineRows
    .map((row, index) => {
      const quantity = Math.max(1, Math.floor(getNumberFromKeys(row, ["quantity", "qty"]) || 1));
      const lineNetAmount = getNumberFromKeys(row, ["netAmount", "net_amount", "total", "totalAmount", "amount"]);
      const unitPriceCandidate = getNumberFromKeys(row, ["price", "unitPrice", "unit_price", "sellingPrice", "rate"]);
      const unitPrice = unitPriceCandidate > 0 ? unitPriceCandidate : lineNetAmount > 0 ? lineNetAmount / quantity : 0;
      const lineDiscount = getNumberFromKeys(row, ["discount", "discountAmount", "discount_amount"]);
      const addonsRaw = row.addons;
      const addons = Array.isArray(addonsRaw)
        ? addonsRaw
            .map((addon) => {
              const addonRecord = asRecord(addon);
              if (!addonRecord) return null;
              const addonId = getStringFromKeys(addonRecord, ["addonId", "id", "itemId", "menuItemId"]);
              if (!addonId) return null;
              return {
                id: addonId,
                name: getStringFromKeys(addonRecord, ["name", "itemName", "addonName"]) || "Addon",
                price: getNumberFromKeys(addonRecord, ["price", "unitPrice", "amount"]),
              };
            })
            .filter((addon): addon is { id: string; name: string; price: number } => Boolean(addon))
        : [];

      const lineId =
        getStringFromKeys(row, ["orderLineId", "order_line_id", "lineId", "line_id", "id"]) ||
        `restored-line-${index + 1}`;
      const menuItemId = getStringFromKeys(row, ["menuItemId", "menu_item_id", "itemId", "item_id", "id"]) || lineId;
      const name = getStringFromKeys(row, ["menuItemName", "itemName", "name", "productName", "title"]) || `Item ${index + 1}`;

      return {
        id: menuItemId,
        menuItemId,
        lineId,
        name,
        category: "General",
        price: Math.max(0, unitPrice),
        quantity,
        variantId: getStringFromKeys(row, ["variantId", "variant_id"]),
        variantName: getStringFromKeys(row, ["variantName", "variant_name"]),
        addons,
        itemDiscountType: lineDiscount > 0 ? "AMOUNT" : "PERCENT",
        itemDiscountPercent: 0,
        itemDiscountAmount: Math.max(0, lineDiscount),
      } as OrderItem;
    })
    .filter((item) => item.quantity > 0);
};

const DRAFT_STORAGE_VERSION = 2;
const ORDER_LABEL_PREFIX = "Order ";

type StoredPosDraft = {
  version: number;
  timestamp: number;
  activeOrders: typeof initialPOSState.activeOrders;
  activeOrderId: string;
  orderType: typeof initialPOSState.orderType;
  selectedTable: string;
  selectedWaiterId: string;
  selectedCustomer: typeof initialPOSState.selectedCustomer;
  deliveryCustomerName: string;
  deliveryCustomerMobile: string;
  deliveryAddress: string;
  orderItems: typeof initialPOSState.orderItems;
  discountType: typeof initialPOSState.discountType;
  discountPercent: number;
  discountFixedAmount: number;
  discountInput: string;
};

const migrateActiveOrders = (orders: unknown[]): ActiveDraftOrder[] =>
  orders
    .filter((row): row is Record<string, unknown> => typeof row === "object" && row !== null && !Array.isArray(row))
    .map((row) => {
      const base = row as unknown as ActiveDraftOrder;
      return {
        ...base,
        discountType: base.discountType === "AMOUNT" ? "AMOUNT" : "PERCENT",
        discountPercent: typeof base.discountPercent === "number" && Number.isFinite(base.discountPercent) ? base.discountPercent : 0,
        discountFixedAmount:
          typeof base.discountFixedAmount === "number" && Number.isFinite(base.discountFixedAmount) ? base.discountFixedAmount : 0,
        discountInput: typeof base.discountInput === "string" ? base.discountInput : "",
        deliveryCustomerName: typeof base.deliveryCustomerName === "string" ? base.deliveryCustomerName : "",
        deliveryCustomerMobile: typeof base.deliveryCustomerMobile === "string" ? base.deliveryCustomerMobile : "",
        deliveryAddress: typeof base.deliveryAddress === "string" ? base.deliveryAddress : "",
      };
    });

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

const normalizeOrderLabels = (orders: ActiveDraftOrder[]): ActiveDraftOrder[] => {
  const used = new Set<string>();
  const seenNumericLabelCount = new Map<number, number>();
  let maxNumericLabel = 0;

  for (const order of orders) {
    const number = parseOrderLabelNumber(order.label);
    if (number > 0) {
      maxNumericLabel = Math.max(maxNumericLabel, number);
      seenNumericLabelCount.set(number, (seenNumericLabelCount.get(number) ?? 0) + 1);
    }
  }

  let cursor = Math.max(maxNumericLabel + 1, 1);

  return orders.map((order) => {
    const originalLabel = order.label.trim();
    const number = parseOrderLabelNumber(originalLabel);
    const isDuplicateNumber = number > 0 && (seenNumericLabelCount.get(number) ?? 0) > 1;
    const isTakenTextLabel = originalLabel.length > 0 && used.has(originalLabel.toLowerCase());

    let nextLabel = originalLabel;
    if (number > 0 && isDuplicateNumber) {
      nextLabel = "";
    }
    if (isTakenTextLabel) {
      nextLabel = "";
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

type KotPrintedItemSnapshot = {
  signature: string;
  quantity: number;
};

type KotPrintedOrderSnapshot = Record<string, KotPrintedItemSnapshot>;

const buildKotItemSignature = (item: OrderItem): string => {
  const addonSignature = (item.addons ?? [])
    .map((addon) => `${addon.id}:${addon.name}:${addon.price}`)
    .sort()
    .join("|");

  return [item.menuItemId || item.id, item.variantId || "", addonSignature].join("::");
};

const buildKotItemDisplayName = (item: OrderItem): string => {
  const parts: string[] = [];
  const variant = item.variantName?.trim() || "";
  if (variant) parts.push(variant);
  const addonNames = (item.addons ?? []).map((addon) => addon.name.trim()).filter(Boolean);
  if (addonNames.length > 0) parts.push(`+ ${addonNames.join(", ")}`);
  if (parts.length === 0) return item.name;
  return `${item.name} (${parts.join(" | ")})`;
};

const buildKotPrintedOrderSnapshot = (orderItems: OrderItem[]): KotPrintedOrderSnapshot => {
  return orderItems.reduce<KotPrintedOrderSnapshot>((acc, item) => {
    const safeQty = Math.max(0, Math.floor(item.quantity));
    if (safeQty <= 0) return acc;
    acc[item.lineId] = {
      signature: buildKotItemSignature(item),
      quantity: safeQty,
    };
    return acc;
  }, {});
};

const buildKotDeltaItems = (
  orderItems: OrderItem[],
  previousSnapshot: KotPrintedOrderSnapshot | undefined,
  printedAtTime: string
) => {
  return orderItems.flatMap((item) => {
    const currentQty = Math.max(0, Math.floor(item.quantity));
    if (currentQty <= 0) return [];

    const currentSignature = buildKotItemSignature(item);
    const previous = previousSnapshot?.[item.lineId];
    let nextQtyToPrint = 0;

    if (!previous) {
      // First time this line appears in KOT snapshot.
      nextQtyToPrint = currentQty;
    } else if (previous.signature !== currentSignature) {
      // Variant/add-on/customization changed, re-send current line details.
      nextQtyToPrint = currentQty;
    } else if (currentQty > previous.quantity) {
      // Existing line quantity increased, send only the increment.
      nextQtyToPrint = currentQty - previous.quantity;
    }

    if (nextQtyToPrint <= 0) return [];
    return [
      {
        name: buildKotItemDisplayName(item),
        qty: nextQtyToPrint,
        time: printedAtTime,
      },
    ];
  });
};

const extractKotOrderRef = (
  response: unknown
): {
  orderId: string;
  orderLineIds: string[];
} => {
  const root = asRecord(response);
  const data = asRecord(root?.data);
  const order = asRecord(data?.order) ?? asRecord(root?.order);
  const nodes = [root, data, order].filter((node): node is Record<string, unknown> => Boolean(node));

  /** Match admin `getOrderId` / order APIs — POST bodies often use `saleOrderId` without a top-level `id`. */
  const orderIdKeys = ["id", "saleOrderId", "sale_order_id", "orderId", "order_id", "invoiceId", "invoice_id"];
  let orderId = "";
  for (const node of nodes) {
    orderId = getStringFromKeys(node, orderIdKeys);
    if (orderId) break;
  }

  const lineIds: string[] = [];
  const seen = new Set<string>();
  const lineKeySets = [
    ["orderLines", "lines", "orderLineItems", "lineItems", "items"],
    ["orderLines", "lines", "orderLineItems", "lineItems", "items"],
    ["orderLines", "lines", "orderLineItems", "lineItems", "items"],
  ];

  nodes.forEach((node, index) => {
    for (const key of lineKeySets[index] ?? []) {
      const candidate = node[key];
      if (!Array.isArray(candidate)) continue;
      for (const row of candidate) {
        const rowRecord = asRecord(row);
        if (!rowRecord) continue;
        const id = getStringFromKeys(rowRecord, ["orderLineId", "order_line_id", "lineId", "line_id", "id"]);
        if (id && !seen.has(id)) {
          seen.add(id);
          lineIds.push(id);
        }
      }
    }
  });

  return { orderId, orderLineIds: lineIds };
};

export const usePOSController = () => {
  const sidebar = useSidebar();
  const { closeMobileSidebar, toggleMobileSidebar } = sidebar;
  const [state, dispatch] = useReducer(posReducer, initialPOSState);
  const [isCreatingCustomer, setIsCreatingCustomer] = useState(false);
  const [isPrintingKot, setIsPrintingKot] = useState(false);
  const [isReceiptPreviewOpen, setIsReceiptPreviewOpen] = useState(false);
  const [isPreparingReceiptPreview, setIsPreparingReceiptPreview] = useState(false);
  const [receiptPreviewHtml, setReceiptPreviewHtml] = useState("");
  const kotPrintedSnapshotsRef = useRef<Record<string, KotPrintedOrderSnapshot>>({});
  const didAttemptDraftRestoreRef = useRef(false);
  /** Set synchronously when KOT creates a server bill so pay() cannot miss `backendOrderId` before React re-renders. */
  const currentOrderIdRef = useRef("");
  usePOSBootstrapData(dispatch);

  useEffect(() => {
    return () => {
      closeMobileSidebar();
    };
  }, [closeMobileSidebar]);

  const derived = useMemo(() => derivePOSState(state), [state]);

  useEffect(() => {
    const active = state.activeOrders.find((order) => order.id === state.activeOrderId);
    currentOrderIdRef.current = active?.backendOrderId?.trim() ?? "";
  }, [state.activeOrders, state.activeOrderId]);

  const draftStorageKey = useMemo(() => {
    const session = getAuthSession();
    const cashierId =
      (session?.user && typeof session.user === "object" ? (session.user as Record<string, unknown>).id : "") || "";
    const terminalId = state.sessionRegisterId.trim() || session?.registerId?.trim() || "";
    return `pos:draft:${terminalId || cashierId || "default"}`;
  }, [state.sessionRegisterId]);

  useEffect(() => {
    if (!state.isHydrated) return;
    if (didAttemptDraftRestoreRef.current) return;
    didAttemptDraftRestoreRef.current = true;

    try {
      const raw = globalThis.localStorage?.getItem(draftStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as StoredPosDraft;
      if (!parsed || !Array.isArray(parsed.activeOrders)) return;
      if (parsed.version !== 1 && parsed.version !== DRAFT_STORAGE_VERSION) return;
      const migratedOrders = normalizeOrderLabels(migrateActiveOrders(parsed.activeOrders));
      const hasHeldBill = migratedOrders.some((order) => (order?.orderItems?.length ?? 0) > 0);
      if (!hasHeldBill) return;

      const activeDraftId = migratedOrders.some((order) => order.id === parsed.activeOrderId)
        ? parsed.activeOrderId
        : migratedOrders[0]?.id;
      if (!activeDraftId) return;
      const activeDraft = migratedOrders.find((order) => order.id === activeDraftId);
      if (!activeDraft) return;

      dispatch({
        type: "PATCH",
        payload: {
          activeOrders: migratedOrders,
          activeOrderId: activeDraftId,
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
          finalizeState: "DRAFT",
        },
      });
      toast.success("Held bill resumed.");
    } catch {
      // Ignore malformed draft payloads.
    }
  }, [draftStorageKey, state.isHydrated]);

  useEffect(() => {
    if (!state.isHydrated) return;
    const hasHeldBill = state.activeOrders.some((order) => order.orderItems.length > 0);
    if (!hasHeldBill) {
      globalThis.localStorage?.removeItem(draftStorageKey);
      return;
    }

    const payload: StoredPosDraft = {
      version: DRAFT_STORAGE_VERSION,
      timestamp: Date.now(),
      activeOrders: state.activeOrders,
      activeOrderId: state.activeOrderId,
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
    };
    globalThis.localStorage?.setItem(draftStorageKey, JSON.stringify(payload));
  }, [
    draftStorageKey,
    state.activeOrderId,
    state.activeOrders,
    state.discountInput,
    state.discountType,
    state.discountPercent,
    state.discountFixedAmount,
    state.isHydrated,
    state.orderItems,
    state.orderType,
    state.selectedCustomer,
    state.selectedTable,
    state.selectedWaiterId,
    state.deliveryCustomerName,
    state.deliveryCustomerMobile,
    state.deliveryAddress,
  ]);

  const restoreOpenOrderForTable = useCallback(
    async (accessToken: string, tableId: string, options?: { quiet?: boolean }): Promise<string> => {
      const normalizedTableId = tableId.trim();
      if (!normalizedTableId) return "";

      const localDraftForTable = state.activeOrders.find(
        (order) => order.orderType === "DINEIN" && order.selectedTable === normalizedTableId && order.backendOrderId?.trim()
      );
      if (localDraftForTable?.backendOrderId?.trim()) {
        currentOrderIdRef.current = localDraftForTable.backendOrderId.trim();
        return currentOrderIdRef.current;
      }

      const openOrder = await getOpenOrderByTable(accessToken, normalizedTableId);
      if (!openOrder) return "";

      const orderId = getOrderIdFromRecord(openOrder);
      if (!orderId) return "";

      const restoredTableId = getTableIdFromOrder(openOrder) || normalizedTableId;
      const restoredOrderType = resolveDraftOrderType(openOrder);
      const restoredItems = toRestoredOrderItems(openOrder);
      const restoredWaiterId = getStringFromKeys(openOrder, ["waiterUserId", "waiter_user_id", "waiterId", "waiter_id"]);
      const customerId = getStringFromKeys(openOrder, ["customerId", "customer_id"]);
      const customerName = getStringFromKeys(openOrder, ["customerName", "customer_name"]);
      const customerMobile = getStringFromKeys(openOrder, ["customerMobile", "customer_mobile", "mobileNumber", "mobile_number"]);
      const deliveryAddress = getStringFromKeys(openOrder, ["deliveryAddress", "delivery_address", "address"]);
      const selectedCustomer =
        state.customers.find((customer) =>
          customerId
            ? customer.id === customerId
            : customerMobile
              ? customer.mobileNumber.trim() === customerMobile
              : customerName
                ? customer.name.trim().toLowerCase() === customerName.toLowerCase()
                : false
        ) ?? null;

      const billDiscount = asRecord(openOrder.billDiscount);
      const rawDiscountType = getStringFromKeys(billDiscount ?? {}, ["type"]).toUpperCase();
      const rawDiscountValue = getNumberFromKeys(billDiscount ?? {}, ["value"]);
      const discountType: DiscountType = rawDiscountType.includes("AMOUNT") ? "AMOUNT" : "PERCENT";
      const discountPercent = discountType === "PERCENT" ? Math.min(Math.max(rawDiscountValue, 0), 100) : 0;
      const discountFixedAmount = discountType === "AMOUNT" ? Math.max(rawDiscountValue, 0) : 0;
      const discountInput = rawDiscountValue > 0 ? String(rawDiscountValue) : "";

      const tableName = state.tables.find((table) => table.id === restoredTableId)?.name ?? restoredTableId;
      const draftLabel = `Table ${tableName}`;
      const activeDraft = state.activeOrders.find((order) => order.id === state.activeOrderId) ?? null;
      const existingDraftForTable = state.activeOrders.find(
        (order) => order.orderType === "DINEIN" && order.selectedTable === restoredTableId
      );
      const canReuseActiveDraft = Boolean(activeDraft && activeDraft.orderItems.length === 0 && !activeDraft.backendOrderId?.trim());

      const baseDraft = existingDraftForTable ?? (canReuseActiveDraft && activeDraft ? activeDraft : createFreshDraft(draftLabel));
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
        orderItems: restoredItems.length > 0 ? restoredItems : baseDraft.orderItems,
        discountType,
        discountPercent,
        discountFixedAmount,
        discountInput,
      };

      const nextActiveOrders = (() => {
        if (existingDraftForTable) {
          return state.activeOrders.map((order) => (order.id === existingDraftForTable.id ? restoredDraft : order));
        }
        if (canReuseActiveDraft && activeDraft) {
          return state.activeOrders.map((order) => (order.id === activeDraft.id ? restoredDraft : order));
        }
        return [...state.activeOrders, restoredDraft];
      })();

      currentOrderIdRef.current = orderId;
      dispatch({
        type: "PATCH",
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
          finalizeState: "DRAFT",
        },
      });

      if (!options?.quiet) {
        toast.success(`Restored open bill for ${tableName}.`);
      }
      return orderId;
    },
    [state.activeOrderId, state.activeOrders, state.customers, state.tables]
  );

  const buildCurrentBillPreviewHtml = useCallback(
    async (options?: { invoiceNumber?: string }): Promise<string | null> => {
      if (state.orderItems.length === 0) {
        toast.error("Add items before printing bill.");
        return null;
      }

      const session = getAuthSession();
      if (!session?.accessToken) {
        toast.error("Session expired. Please sign in again.");
        return null;
      }

      try {
        const nowIso = new Date().toISOString();
        const persistedSettings = readPersistedPrintSettings();
        const template = await loadPrintTemplate(session.accessToken, "BILL");
        if (!template.templateHtml.trim()) {
          throw new Error("No BILL template has been saved. Ask your admin to configure one in Print Settings.");
        }

        const orderItems = state.orderItems.map((item) => ({
          id: item.lineId,
          name: item.name,
          quantity: item.quantity,
          qty: item.quantity,
          unitPrice: item.price,
          price: item.price,
          totalPrice: item.price * item.quantity,
        }));

        const sessionUserRecord = session.user as Record<string, unknown>;
        const sessionUserName =
          (typeof sessionUserRecord.name === "string" && sessionUserRecord.name.trim()) ||
          (typeof sessionUserRecord.displayName === "string" && sessionUserRecord.displayName.trim()) ||
          "";
        const roleNames = ["cashier", "admin", "superadmin"];
        const cashierName =
          sessionUserName && !roleNames.includes(sessionUserName.toLowerCase()) ? sessionUserName : getSessionUserId() || "";
        const printableInvoiceNumber =
          options?.invoiceNumber || derived.activeOrder?.backendOrderId?.trim() || currentOrderIdRef.current.trim() || `INV-${Date.now()}`;

        const receiptData = {
          invoiceNumber: printableInvoiceNumber,
          invoiceNo: printableInvoiceNumber,
          cashierName,
          orderType: state.orderType.toLowerCase() as "dine-in" | "takeaway" | "delivery" | "online",
          tableName: derived.selectedTableName || undefined,
          tokenNumber: undefined,
          createdAt: nowIso,
          invoiceDate: new Date(nowIso).toLocaleDateString(),
          customerName: state.selectedCustomer?.name || state.deliveryCustomerName.trim() || undefined,
          items: orderItems,
          subtotal: derived.subtotal,
          discount: derived.discountAmount,
          tax: derived.vatAmount,
          total: derived.total,
          totalAmount: derived.total,
          logoUrl: persistedSettings.receipt.logoUrl,
        };

        const receiptSettings = {
          ...persistedSettings.receipt,
          displayOptions: {
            ...persistedSettings.receipt.displayOptions,
            showLogo: Boolean(persistedSettings.receipt.logoUrl),
          },
        };

        return renderBillTemplatePreview(template.templateHtml, receiptSettings, receiptData);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Failed to load bill template.");
        return null;
      }
    },
    [derived, state.deliveryCustomerName, state.orderItems, state.orderType, state.selectedCustomer]
  );

  const openReceiptPreview = useCallback(
    async (options?: { invoiceNumber?: string }) => {
      setIsPreparingReceiptPreview(true);
      const html = await buildCurrentBillPreviewHtml(options);
      setIsPreparingReceiptPreview(false);
      if (!html) return;
      setReceiptPreviewHtml(html);
      setIsReceiptPreviewOpen(true);
    },
    [buildCurrentBillPreviewHtml]
  );

  const closeReceiptPreview = useCallback(() => {
    setIsReceiptPreviewOpen(false);
  }, []);

  const handlers = {
    setSelectedCategory: (selectedCategory: string) => dispatch({ type: "PATCH", payload: { selectedCategory } }),
    setOrderType: (orderType: typeof state.orderType) => dispatch({ type: "PATCH", payload: { orderType } }),
    setSelectedWaiterId: (selectedWaiterId: string) => dispatch({ type: "PATCH", payload: { selectedWaiterId } }),
    setSearchQuery: (searchQuery: string) => dispatch({ type: "PATCH", payload: { searchQuery } }),
    setCustomerSearch: (customerSearch: string) => dispatch({ type: "PATCH", payload: { customerSearch } }),
    setDeliveryCustomerName: (deliveryCustomerName: string) => {
      const trimmedName = deliveryCustomerName.trim();
      if (!trimmedName) {
        dispatch({
          type: "PATCH",
          payload: {
            deliveryCustomerName: "",
            deliveryCustomerMobile: "",
            deliveryAddress: "",
            selectedCustomer: null,
          },
        });
        return;
      }

      const matchedCustomer = state.customers.find((customer) => customer.name.trim().toLowerCase() === trimmedName.toLowerCase()) ?? null;
      if (matchedCustomer) {
        dispatch({
          type: "PATCH",
          payload: {
            selectedCustomer: matchedCustomer,
            deliveryCustomerName: matchedCustomer.name,
            deliveryCustomerMobile: matchedCustomer.mobileNumber,
            deliveryAddress: matchedCustomer.address ?? "",
          },
        });
        return;
      }

      dispatch({ type: "PATCH", payload: { deliveryCustomerName, selectedCustomer: null } });
    },
    setDeliveryCustomerMobile: (deliveryCustomerMobile: string) => dispatch({ type: "PATCH", payload: { deliveryCustomerMobile } }),
    setDeliveryAddress: (deliveryAddress: string) => dispatch({ type: "PATCH", payload: { deliveryAddress } }),
    setDiscountInput: (discountInput: string) => dispatch({ type: "PATCH", payload: { discountInput } }),
    setDiscountType: (discountType: DiscountType) => dispatch({ type: "PATCH", payload: { discountType } }),
    setSelectedVariantId: (selectedVariantId: string) => dispatch({ type: "PATCH", payload: { selectedVariantId } }),
    setEditQuantity: (editQuantity: number) => dispatch({ type: "PATCH", payload: { editQuantity } }),
    setEditDiscountType: (editDiscountType: DiscountType) => dispatch({ type: "PATCH", payload: { editDiscountType } }),
    setEditDiscountPercent: (editDiscountPercent: number) => dispatch({ type: "PATCH", payload: { editDiscountPercent } }),
    setEditDiscountAmount: (editDiscountAmount: number) => dispatch({ type: "PATCH", payload: { editDiscountAmount } }),
    toggleMobileSidebar,
    openTableModal: () => dispatch({ type: "PATCH", payload: { isTableModalOpen: true } }),
    closeTableModal: () => dispatch({ type: "PATCH", payload: { isTableModalOpen: false } }),
    openCustomerModal: () => dispatch({ type: "PATCH", payload: { isCustomerModalOpen: true } }),
    closeCustomerModal: () => dispatch({ type: "PATCH", payload: { isCustomerModalOpen: false } }),
    openOrdersModal: () => dispatch({ type: "PATCH", payload: { isOrdersModalOpen: true } }),
    closeOrdersModal: () => dispatch({ type: "PATCH", payload: { isOrdersModalOpen: false } }),
    openDiscountModal: () =>
      dispatch({
        type: "PATCH",
        payload: {
          isDiscountModalOpen: true,
          discountInput:
            state.discountType === "AMOUNT"
              ? state.discountFixedAmount > 0
                ? String(state.discountFixedAmount)
                : state.discountInput
              : state.discountPercent > 0
                ? String(state.discountPercent)
                : state.discountInput,
        },
      }),
    closeDiscountModal: () => dispatch({ type: "PATCH", payload: { isDiscountModalOpen: false } }),
    openPaymentModal: () => dispatch({ type: "PATCH", payload: { isPaymentModalOpen: true } }),
    closePaymentModal: () => dispatch({ type: "PATCH", payload: { isPaymentModalOpen: false } }),
    printKOT: async () => {
      if (state.orderItems.length === 0) return toast.error("Add items before printing KOT.");
      const session = getAuthSession();
      if (!session?.accessToken) return toast.error("Session expired. Please sign in again.");
      if (!derived.resolvedRegisterId) {
        return toast.error("Cashier must select a register before printing KOT.");
      }

      setIsPrintingKot(true);
      try {
        const selectRegisterResponse = await selectRegister(session.accessToken, derived.resolvedRegisterId);
        let kotAccessToken = session.accessToken;
        try {
          const updatedSession = resolveSessionAfterRegisterSelection(
            selectRegisterResponse,
            session,
            derived.resolvedRegisterId,
            state.registerCatalog.find((register) => register.id === derived.resolvedRegisterId)?.name?.trim()
          );
          kotAccessToken = updatedSession.accessToken;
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
                state.registerCatalog.find((register) => register.id === derived.resolvedRegisterId)?.name?.trim() ||
                session.user.register?.trim() ||
                derived.resolvedRegisterId,
            },
          });
        }

        let orderId = derived.activeOrder?.backendOrderId?.trim() || currentOrderIdRef.current.trim() || "";

        if (!orderId && state.orderType === "DINEIN" && state.selectedTable) {
          orderId = await restoreOpenOrderForTable(kotAccessToken, state.selectedTable, { quiet: true });
        }

        const displayOrderId = orderId || `DRAFT-${Date.now()}`;
        const activeOrderSnapshotKey = state.activeOrderId || displayOrderId;
        const previousKotSnapshot = kotPrintedSnapshotsRef.current[activeOrderSnapshotKey];
        const kotItemPrintTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        const kotDeltaItems = buildKotDeltaItems(state.orderItems, previousKotSnapshot, kotItemPrintTime);

        if (kotDeltaItems.length === 0) {
          toast("No new KOT changes to print.", { icon: "i" });
          return;
        }

        const kotPreviewData = {
          orderDate: new Date().toISOString().split("T")[0],
          orderNo: displayOrderId,
          orderType: state.orderType.toLowerCase(),
          items: kotDeltaItems,
        };

        const kotTemplate = await loadPrintTemplate(kotAccessToken, "KOT");
        if (!kotTemplate.templateHtml.trim()) {
          throw new Error(
            "No KOT template has been saved. Ask your admin to configure one in Print Settings."
          );
        }
        const cleanKotTemplate = stripInjectedSnippetArtifacts(kotTemplate.templateHtml, "KOT");
        const kotPreviewHtml = injectDataIntoTemplate(cleanKotTemplate, "KOT", kotPreviewData);

        const popup = window.open("", "_blank");
        if (!popup) {
          toast.error("Enable pop-ups to print KOT.");
          return;
        }
        popup.document.write(kotPreviewHtml);
        popup.document.close();
        popup.focus();
        popup.onafterprint = () => popup.close();
        popup.print();

        kotPrintedSnapshotsRef.current[activeOrderSnapshotKey] = buildKotPrintedOrderSnapshot(state.orderItems);

        toast.success("KOT printed.");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Failed to prepare KOT for printing.");
      } finally {
        setIsPrintingKot(false);
      }
    },
    printBill: () => {
      void openReceiptPreview();
    },
    closeReceiptPreviewModal: closeReceiptPreview,
    clearOrder: () => {
      const session = getAuthSession();
      const activeDraft = state.activeOrders.find((order) => order.id === state.activeOrderId) ?? null;
      const backendOrderId = activeDraft?.backendOrderId?.trim() || currentOrderIdRef.current.trim();

      void (async () => {
        if (session?.accessToken && backendOrderId) {
          try {
            await closeOrderBill(session.accessToken, backendOrderId, true);
          } catch (error) {
            if (!isOrderAlreadyClosedError(error)) {
              toast.error(error instanceof Error ? error.message : "Failed to cancel the order on the server.");
            }
          }
        }

        currentOrderIdRef.current = "";
        delete kotPrintedSnapshotsRef.current[state.activeOrderId];

        const updatedOrders = state.activeOrders.filter((o) => o.id !== state.activeOrderId);
        const nextDraft = updatedOrders[0] ?? null;
        const hasHeldBill = updatedOrders.some((order) => order.orderItems.length > 0);

        if (hasHeldBill && nextDraft) {
          const payload: StoredPosDraft = {
            version: DRAFT_STORAGE_VERSION,
            timestamp: Date.now(),
            activeOrders: updatedOrders,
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
          };
          globalThis.localStorage?.setItem(draftStorageKey, JSON.stringify(payload));
        } else {
          globalThis.localStorage?.removeItem(draftStorageKey);
        }

        dispatch({
          type: "SET_ACTIVE_ORDERS",
          payload: updatedOrders,
        });

        if (updatedOrders.length > 0) {
          const nextOrderId = nextDraft?.id ?? updatedOrders[0].id;
          dispatch({ type: "SET_ACTIVE_ORDER_ID", payload: nextOrderId });
          if (nextDraft) {
            dispatch({ type: "LOAD_DRAFT", payload: nextDraft });
          }
          return;
        }

        dispatch({ type: "SET_ACTIVE_ORDER_ID", payload: "" });
        dispatch({
          type: "PATCH",
          payload: {
            orderType: "TAKEAWAY",
            selectedTable: "",
            selectedWaiterId: "",
            selectedCustomer: null,
            deliveryCustomerName: "",
            deliveryCustomerMobile: "",
            deliveryAddress: "",
            orderItems: [],
            discountType: "PERCENT",
            discountPercent: 0,
            discountFixedAmount: 0,
            discountInput: "",
            finalizeState: "DRAFT",
          },
        });
      })();
    },
    updateQty: (lineId: string, delta: number) =>
      dispatch({ type: "SET_ORDER_ITEMS", payload: updateOrderQty(state.orderItems, lineId, delta) }),
    updateItemDetails: (
      lineId: string,
      next: { quantity: number; price: number; itemDiscountType: "PERCENT" | "AMOUNT"; itemDiscountPercent: number; itemDiscountAmount: number }
    ) => dispatch({ type: "SET_ORDER_ITEMS", payload: updateOrderItemDetails(state.orderItems, lineId, next) }),
    toggleAddonSelection: (addonId: string) =>
      dispatch({
        type: "PATCH",
        payload: {
          selectedAddonIds: state.selectedAddonIds.includes(addonId)
            ? state.selectedAddonIds.filter((id) => id !== addonId)
            : [...state.selectedAddonIds, addonId],
        },
      }),
    closeItemOptionsModal: () =>
      dispatch({
        type: "PATCH",
        payload: {
          isItemOptionsModalOpen: false,
          selectedMenuItem: null,
          selectedVariantId: "",
          selectedAddonIds: [],
          editingItemLineId: "",
          editQuantity: 1,
          editDiscountType: "PERCENT",
          editDiscountPercent: 0,
          editDiscountAmount: 0,
        },
      }),
    handleMenuItemClick: (item: MenuItem) => {
      const variants = item.variants ?? [];
      const addons = item.addons ?? [];
      const defaultVariant = variants.find((variant) => variant.isDefault);
      const hasVariantSelection = variants.length > 1 || (variants.length === 1 && !defaultVariant);
      const hasAddonSelection = addons.length > 0;
      if (!hasVariantSelection && !hasAddonSelection) {
        dispatch({
          type: "SET_ORDER_ITEMS",
          payload: addItemToOrder(state.orderItems, item, defaultVariant ?? variants[0] ?? null, []),
        });
        return;
      }
      dispatch({
        type: "PATCH",
        payload: {
          selectedMenuItem: item,
          selectedVariantId: (defaultVariant ?? variants[0])?.id || "",
          selectedAddonIds: [],
          editQuantity: 1,
          editDiscountType: "PERCENT",
          editDiscountPercent: 0,
          editDiscountAmount: 0,
          isItemOptionsModalOpen: true,
        },
      });
    },
    confirmItemOptions: () => {
      if (!state.selectedMenuItem) return;
      const chosenVariant = getSelectedVariant(state.selectedMenuItem, state.selectedVariantId);
      const chosenAddons = (state.selectedMenuItem.addons ?? []).filter((addon) =>
        state.selectedAddonIds.includes(addon.id)
      );
      dispatch({
        type: "PATCH",
        payload: {
          orderItems: addItemToOrder(
            state.orderItems,
            state.selectedMenuItem,
            chosenVariant,
            chosenAddons,
            state.editQuantity,
            state.editDiscountType,
            state.editDiscountPercent,
            state.editDiscountAmount
          ),
          isItemOptionsModalOpen: false,
          selectedMenuItem: null,
          selectedVariantId: "",
          selectedAddonIds: [],
          editQuantity: 1,
          editDiscountType: "PERCENT",
          editDiscountPercent: 0,
          editDiscountAmount: 0,
        },
      });
    },
    handleItemEditClick: (item: OrderItem) => {
      // Open item options modal in edit mode
      dispatch({
        type: "PATCH",
        payload: {
          selectedMenuItem: item as MenuItem,
          selectedVariantId: item.variantId || "",
          selectedAddonIds: item.addons?.map((addon) => addon.id) ?? [],
          editingItemLineId: item.lineId,
          editQuantity: item.quantity,
          editDiscountType: item.itemDiscountType ?? "PERCENT",
          editDiscountPercent: item.itemDiscountPercent ?? 0,
          editDiscountAmount: item.itemDiscountAmount ?? 0,
          isItemOptionsModalOpen: true,
        },
      });
    },
    confirmItemEdit: () => {
      if (!state.selectedMenuItem || !state.editingItemLineId) return;
      const chosenVariant = getSelectedVariant(state.selectedMenuItem, state.selectedVariantId);
      const chosenAddons = (state.selectedMenuItem.addons ?? []).filter((addon) =>
        state.selectedAddonIds.includes(addon.id)
      );
      
      // Update the item with new variant, addons, quantity, and discount
      const updatedItems = state.orderItems.map((item) => {
        if (item.lineId !== state.editingItemLineId) return item;
        
        // Calculate new price based on variant and addons
        const basePrice = chosenVariant?.price ?? item.price;
        const addonsTotal = chosenAddons.reduce((sum, addon) => sum + addon.price, 0);
        
        return {
          ...item,
          variantId: chosenVariant?.id || "",
          variantName: chosenVariant?.name,
          addons: chosenAddons,
          quantity: state.editQuantity,
          price: basePrice + addonsTotal,
          itemDiscountType: state.editDiscountType,
          itemDiscountPercent: state.editDiscountType === "PERCENT" ? state.editDiscountPercent : 0,
          itemDiscountAmount: state.editDiscountType === "AMOUNT" ? state.editDiscountAmount : 0,
        };
      });
      
      dispatch({
        type: "PATCH",
        payload: {
          orderItems: updatedItems,
          isItemOptionsModalOpen: false,
          selectedMenuItem: null,
          selectedVariantId: "",
          selectedAddonIds: [],
          editingItemLineId: "",
          editQuantity: 1,
          editDiscountType: "PERCENT",
          editDiscountPercent: 0,
          editDiscountAmount: 0,
        },
      });
    },
    switchDraftOrder: (draftId: string) => {
      const target = state.activeOrders.find((order) => order.id === draftId);
      if (!target) return;
      dispatch({ type: "LOAD_DRAFT", payload: target });
      dispatch({ type: "SET_ACTIVE_ORDER_ID", payload: target.id });
      // Restore backend order ID so clearing/updating works properly
      if (target.backendOrderId) {
        currentOrderIdRef.current = target.backendOrderId;
      }
    },
    saveCurrentAsDraftAndClear: () => {
      if (state.orderItems.length === 0) return toast.error("Add items before submitting draft.");
      const currentOrderLabel = derived.activeOrder?.label?.trim() ?? "";
      const normalizedCurrentLabel = currentOrderLabel.toLowerCase();
      const hasDuplicateCurrentLabel = state.activeOrders.some(
        (order) => order.id !== state.activeOrderId && order.label.trim().toLowerCase() === normalizedCurrentLabel
      );
      const label =
        state.orderType === "DINEIN" && derived.selectedTableName
          ? `Table ${derived.selectedTableName}`
          : parseOrderLabelNumber(currentOrderLabel) > 0 && !hasDuplicateCurrentLabel
            ? currentOrderLabel
            : getNextOrderLabel(state.activeOrders);
      const updatedOrders = state.activeOrders.map((order) =>
        order.id === state.activeOrderId
          ? {
              ...order,
              label,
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
            }
          : order
      );
      const freshDraft = createFreshDraft(getNextOrderLabel(updatedOrders));
      dispatch({
        type: "PATCH",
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
          finalizeState: "DRAFT",
        },
      });
      toast.success("Draft submitted. POS is ready for next order.");
    },
    applyDiscount: (discountTypeArg?: DiscountType, discountInputArg?: string) => {
      const mode = discountTypeArg ?? state.discountType;
      const rawInput = discountInputArg ?? state.discountInput;
      const parsed = Number(rawInput);
      if (!Number.isFinite(parsed) || parsed < 0) {
        return toast.error("Enter a valid discount value.");
      }

      const subtotal = derived.subtotal;
      if (subtotal <= 0) return toast.error("Add items before applying a discount.");

      if (mode === "PERCENT") {
        if (parsed > 100) return toast.error("Percentage discount cannot exceed 100%.");
        dispatch({
          type: "PATCH",
          payload: {
            discountType: "PERCENT",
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
        type: "PATCH",
        payload: {
          discountType: "AMOUNT",
          discountPercent: 0,
          discountFixedAmount: capped,
          discountInput: String(capped),
          isDiscountModalOpen: false,
        },
      });
    },
    selectCustomer: (customer: typeof state.selectedCustomer) =>
      dispatch({
        type: "PATCH",
        payload: {
          selectedCustomer: customer,
          deliveryCustomerName: customer?.name ?? state.deliveryCustomerName,
          deliveryCustomerMobile: customer?.mobileNumber ?? state.deliveryCustomerMobile,
          deliveryAddress: customer?.address ?? state.deliveryAddress,
          isCustomerModalOpen: false,
        },
      }),
    createCustomer: async (nameInput: string, mobileInput: string, addressInput: string) => {
      const name = nameInput.trim();
      const mobileRaw = mobileInput.trim();
      const mobileNumber = mobileRaw.replace(/\D/g, "");
      void addressInput;

      if (!name) return toast.error("Customer name is required.");
      if (!mobileRaw) return toast.error("Mobile number is required.");
      if (!/^[0-9]{10,15}$/.test(mobileNumber)) {
        return toast.error("Mobile number must be 10-15 digits (numbers only).");
      }

      const session = getAuthSession();
      if (!session?.accessToken) return toast.error("Session expired. Please sign in again.");

      setIsCreatingCustomer(true);
      try {
        const created = await createCustomer(session.accessToken, {
          name,
          mobileNumber,
        });
        const normalized = normalizePosCustomers([created])[0];
        if (!normalized) throw new Error("Failed to normalize created customer.");
        const exists = state.customers.some((customer) => customer.id === normalized.id);
        dispatch({
          type: "PATCH",
          payload: {
            customers: exists ? state.customers : [normalized, ...state.customers],
            selectedCustomer: normalized,
            isCustomerModalOpen: false,
            customerSearch: "",
          },
        });
        toast.success("Customer added successfully.");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Failed to create customer.");
      } finally {
        setIsCreatingCustomer(false);
      }
    },
    selectTable: async (tableId: string) => {
      dispatch({ type: "PATCH", payload: { selectedTable: tableId, isTableModalOpen: false, orderType: "DINEIN" } });
      const session = getAuthSession();
      if (!session?.accessToken) return;
      try {
        await restoreOpenOrderForTable(session.accessToken, tableId, { quiet: false });
      } catch {
        // If lookup fails, cashier can still continue and create a new order later.
      }
    },
    pay: async (payments: SplitPaymentLine[]) => {
      if (state.orderItems.length === 0) return;
      const session = getAuthSession();
      if (!session?.accessToken) return toast.error("Session expired. Please sign in again.");
      const normalizedPayments = payments
        .filter((payment) => payment.method !== "CREDIT")
        .map((payment) => ({
          method: payment.method,
          amount: Number.isFinite(payment.amount) ? Math.max(payment.amount, 0) : 0,
        }))
        .filter((payment) => payment.amount > 0);
      const totalPaid = normalizedPayments.reduce((sum, payment) => sum + payment.amount, 0);
      if (totalPaid - derived.total > 0.01) {
        return toast.error(`Total paid cannot exceed LKR ${derived.total.toFixed(2)}.`);
      }
      const hasOutstandingBalance = derived.total - totalPaid > 0.01;

      let customerForSale = state.selectedCustomer;
      if (state.orderType === "DELIVERY") {
        const name = state.deliveryCustomerName.trim();
        const mobile = state.deliveryCustomerMobile.trim().replace(/\D/g, "");
        const address = state.deliveryAddress.trim();
        if (!name) return toast.error("Customer name is required for delivery orders.");
        if (!/^[0-9]{10,15}$/.test(mobile)) {
          return toast.error("Customer mobile number must be 10-15 digits for delivery orders.");
        }
        if (!address) return toast.error("Delivery address is required for delivery orders.");
      }
      if (hasOutstandingBalance && !customerForSale && !state.deliveryCustomerName.trim()) {
        dispatch({ type: "PATCH", payload: { isCustomerModalOpen: true } });
        return toast.error("Select a customer for credit payment.");
      }
      if (!derived.resolvedRegisterId) return toast.error("Cashier must select a register before creating orders.");



      if (hasOutstandingBalance && !customerForSale) {
        const customerName = state.deliveryCustomerName.trim();
        const customerMobile = state.deliveryCustomerMobile.trim().replace(/\D/g, "");
        const matchedCustomer =
          state.customers.find(
            (customer) =>
              customer.name.trim().toLowerCase() === customerName.toLowerCase() || customer.mobileNumber.trim() === customerMobile
          ) ?? null;

        try {
          if (matchedCustomer) {
            customerForSale = matchedCustomer;
            dispatch({ type: "PATCH", payload: { selectedCustomer: matchedCustomer } });
          } else if (customerName) {
            const created = await createCustomer(session.accessToken, {
              name: customerName,
              mobileNumber: customerMobile,
            });
            const normalized = normalizePosCustomers([created])[0];
            if (!normalized) throw new Error("Failed to normalize created customer.");

            customerForSale = normalized;
            const exists = state.customers.some((customer) => customer.id === normalized.id);
            dispatch({
              type: "PATCH",
              payload: {
                customers: exists ? state.customers : [normalized, ...state.customers],
                selectedCustomer: normalized,
              },
            });
          }
        } catch (error) {
          return toast.error(error instanceof Error ? error.message : "Failed to create customer.");
        }
      }

      dispatch({ type: "PATCH", payload: { isSubmitting: true, finalizeState: "FINALIZING" } });
      try {
        const selectRegisterResponse = await selectRegister(session.accessToken, derived.resolvedRegisterId);
        let orderAccessToken = session.accessToken;
        try {
          const updatedSession = resolveSessionAfterRegisterSelection(
            selectRegisterResponse,
            session,
            derived.resolvedRegisterId,
            state.registerCatalog.find((register) => register.id === derived.resolvedRegisterId)?.name?.trim()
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
                state.registerCatalog.find((register) => register.id === derived.resolvedRegisterId)?.name?.trim() ||
                session.user.register?.trim() ||
                derived.resolvedRegisterId,
            },
          });
        }
        const saleState = customerForSale ? { ...state, selectedCustomer: customerForSale } : state;
        const isCreditSale = derived.total - totalPaid > 0.01;
        const payload = buildSalePayload({
          payments: normalizedPayments,
          method: normalizedPayments[0]?.method as PaymentMethod | undefined,
          state: saleState,
          derived,
          actorId: getSessionUserId(),
          idempotencyKey: derived.activeOrder?.idempotencyKey,
        });
        // Always call createSaleOrder (POST /orders) to finalize the sale as required by the backend
        const orderResponse = await createSaleOrder(orderAccessToken, payload);

        const resolvedOrderId = (() => {
          const extracted = extractKotOrderRef(orderResponse);
          return extracted.orderId || "";
        })();

        if (resolvedOrderId) {
          currentOrderIdRef.current = resolvedOrderId;
          dispatch({
            type: "SET_ACTIVE_ORDERS",
            payload: state.activeOrders.map((order) =>
              order.id === state.activeOrderId ? { ...order, backendOrderId: resolvedOrderId } : order
            ),
          });
        }

        if (resolvedOrderId) {
          try {
            await closeOrderBill(orderAccessToken, resolvedOrderId, isCreditSale);
          } catch (closeError) {
            if (!isOrderAlreadyClosedError(closeError)) {
              throw closeError;
            }
          }
        }

        void openReceiptPreview({ invoiceNumber: resolvedOrderId });

        toast.success("Order placed successfully.");
        if (orderResponse && typeof orderResponse === "object") {
          const responseBody = orderResponse as Record<string, unknown>;
          const warningCandidates = [responseBody.stockWarnings, responseBody.warnings, responseBody.alerts, responseBody.messages];
          const warningText = warningCandidates
            .flatMap((candidate) =>
              Array.isArray(candidate) ? candidate.map((item) => (typeof item === "string" ? item.trim() : "")) : []
            )
            .filter(Boolean)
            .join("\n");
          if (warningText) toast.error(`Stock warnings:\n${warningText}`, { duration: 6000 });
        }
        const updatedSession = getAuthSession();
        const persistedId = updatedSession?.user?.registerId?.trim() || updatedSession?.registerId?.trim() || derived.resolvedRegisterId;
        currentOrderIdRef.current = "";
        delete kotPrintedSnapshotsRef.current[state.activeOrderId];
        const remainingDrafts = state.activeOrders.filter((order) => order.id !== state.activeOrderId);
        const fallbackDraft = createFreshDraft("Order 1");
        const nextDraft = remainingDrafts[0] ?? fallbackDraft;
        const nextOrders = remainingDrafts.length > 0 ? remainingDrafts : [fallbackDraft];
        dispatch({
          type: "PATCH",
          payload: {
            sessionRegisterId: persistedId || state.sessionRegisterId,
            sessionRegisterName:
              (persistedId
                ? state.registerCatalog.find((register) => register.id === persistedId)?.name?.trim() ||
                  updatedSession?.user?.register?.trim() ||
                  persistedId
                : state.sessionRegisterName) || "",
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
            isPaymentModalOpen: false,
            finalizeState: "FINALIZED",
          },
        });
      } catch (error) {
        dispatch({ type: "PATCH", payload: { finalizeState: "FAILED" } });
        toast.error(error instanceof Error ? error.message : "Failed to create bill.");
      } finally {
        dispatch({ type: "PATCH", payload: { isSubmitting: false } });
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
    isPrintingKot,
    isReceiptPreviewOpen,
    isPreparingReceiptPreview,
    receiptPreviewHtml,
  };
};
