import { createSaleOrder } from "@/lib/sales/api";
import { mapApiOrderLineToCart } from "@/lib/print/order-line";
import { buildSalePayload } from "./pos.payload";
import type { POSDerived, POSState } from "../state/pos.types";
import type { OrderItem } from "../types";

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const getStringFromKeys = (record: Record<string, unknown>, keys: string[]): string => {
  for (const key of keys) {
    const v = record[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
};

const resolveOrderId = (orderResponse: unknown): string => {
  const root = asRecord(orderResponse);
  const data = asRecord(root?.data);
  const order = asRecord(data?.order) ?? asRecord(root?.order);
  const nodes = [root, data, order].filter((n): n is Record<string, unknown> => Boolean(n));
  const idKeys = ["id", "saleOrderId", "sale_order_id", "orderId", "order_id"];
  for (const node of nodes) {
    const id = getStringFromKeys(node, idKeys);
    if (id) return id;
  }
  return "";
};

const getOrderLineRecords = (order: Record<string, unknown>): Record<string, unknown>[] => {
  const lines: Record<string, unknown>[] = [];
  for (const key of ["orderLines", "lines", "orderLineItems", "lineItems", "items"]) {
    const candidate = order[key];
    if (!Array.isArray(candidate)) continue;
    for (const row of candidate) {
      const parsed = asRecord(row);
      if (parsed) lines.push(parsed);
    }
    if (lines.length > 0) return lines;
  }
  return lines;
};

export type EnsureDraftOrderResult = {
  orderId: string;
  orderItems: OrderItem[];
};

/**
 * Creates or reuses a server DRAFT order and syncs cart line IDs for KOT print.
 */
export const ensureDraftOrder = async (
  accessToken: string,
  state: POSState,
  derived: POSDerived,
  actorId: string,
  existingOrderId?: string
): Promise<EnsureDraftOrderResult> => {
  if (existingOrderId?.trim()) {
    return { orderId: existingOrderId.trim(), orderItems: state.orderItems };
  }

  const payload = buildSalePayload({
    state,
    derived,
    actorId,
    intent: "DRAFT",
    idempotencyKey: derived.activeOrder?.idempotencyKey,
  });

  const orderResponse = await createSaleOrder(accessToken, payload);
  const orderId = resolveOrderId(orderResponse);

  if (!orderId) {
    throw new Error("Server did not return an order id for the draft.");
  }

  const root = asRecord(orderResponse);
  const data = asRecord(root?.data);
  const orderNode = asRecord(data?.order) ?? asRecord(root?.order) ?? data ?? root;
  const lineRows = orderNode ? getOrderLineRecords(orderNode) : [];

  const orderItems = syncCartLinesWithServer(state.orderItems, lineRows);

  return { orderId, orderItems };
};

export const syncCartLinesWithServer = (
  cartItems: OrderItem[],
  serverLines: Record<string, unknown>[]
): OrderItem[] => {
  if (serverLines.length === 0) return cartItems;

  const used = new Set<number>();

  return cartItems.map((cartLine) => {
    const menuId = cartLine.menuItemId;
    const matchIndex = serverLines.findIndex((row, index) => {
      if (used.has(index)) return false;
      const apiLine = mapApiOrderLineToCart(row);
      return apiLine.menuItemId === menuId || apiLine.id === cartLine.serverOrderLineId;
    });

    if (matchIndex < 0) return cartLine;

    used.add(matchIndex);
    const apiLine = mapApiOrderLineToCart(serverLines[matchIndex]);
    return {
      ...cartLine,
      serverOrderLineId: apiLine.id || cartLine.serverOrderLineId,
      kotPrinted: apiLine.kotPrinted,
      kotEnabled: cartLine.kotEnabled ?? apiLine.kotEnabled,
    };
  });
};

export const markLinesKotPrinted = (
  items: OrderItem[],
  printedLineIds: string[]
): OrderItem[] => {
  const printed = new Set(printedLineIds.map((id) => id.trim()).filter(Boolean));
  return items.map((item) => {
    const serverId = item.serverOrderLineId?.trim();
    if (serverId && printed.has(serverId)) {
      return { ...item, kotPrinted: true };
    }
    return item;
  });
};
