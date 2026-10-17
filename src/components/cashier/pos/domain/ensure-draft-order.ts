import { createSaleOrder, updateSaleOrder } from '@/lib/sales/api';
import {
  isInvoiceIdConflictError,
  getSaleApiErrorStatus,
} from '@/lib/sales/api-errors';
import {
  mapApiOrderLineToCart,
  pickMenuItemIdFromOrderLine,
} from '@/lib/print/order-line';
import { buildSalePayload } from './pos.payload';
import {
  createIdempotencyKey,
  type PaymentMethod,
  type POSDerived,
  type POSState,
  type SplitPaymentLine,
} from '../state/pos.types';
import type { OrderItem } from '../types';

const INVOICE_ID_RETRY_ATTEMPTS = 5;
const RETRY_BASE_DELAY_MS = 250;

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const getStringFromKeys = (
  record: Record<string, unknown>,
  keys: string[],
): string => {
  for (const key of keys) {
    const v = record[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
};

const resolveOrderId = (orderResponse: unknown): string => {
  const root = asRecord(orderResponse);
  const data = asRecord(root?.data);
  const order = asRecord(data?.order) ?? asRecord(root?.order);
  const nodes = [root, data, order].filter((n): n is Record<string, unknown> =>
    Boolean(n),
  );
  const idKeys = ['id', 'saleOrderId', 'sale_order_id', 'orderId', 'order_id'];
  for (const node of nodes) {
    const id = getStringFromKeys(node, idKeys);
    if (id) return id;
  }
  return '';
};

const getOrderLineRecords = (
  order: Record<string, unknown>,
): Record<string, unknown>[] => {
  const lines: Record<string, unknown>[] = [];
  for (const key of [
    'orderLines',
    'lines',
    'orderLineItems',
    'lineItems',
    'items',
  ]) {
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

const needsServerLineSync = (items: OrderItem[]): boolean =>
  items.some((item) => !item.serverOrderLineId?.trim());

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const parseDraftOrderResponse = (
  orderResponse: unknown,
  cartItems: OrderItem[],
  fallbackOrderId?: string,
): { orderId: string; orderItems: OrderItem[] } => {
  const orderId =
    resolveOrderId(orderResponse) || fallbackOrderId?.trim() || '';
  if (!orderId) {
    throw new Error('Server did not return an order id for the draft.');
  }

  const root = asRecord(orderResponse);
  const data = asRecord(root?.data);
  const orderNode =
    asRecord(data?.order) ?? asRecord(root?.order) ?? data ?? root;
  const lineRows = orderNode ? getOrderLineRecords(orderNode) : [];

  return {
    orderId,
    orderItems: syncCartLinesWithServer(cartItems, lineRows),
  };
};

export type EnsureDraftOrderResult = {
  orderId: string;
  orderItems: OrderItem[];
  idempotencyKey?: string;
};

/**
 * Creates or reuses a server DRAFT order and syncs cart line IDs for KOT print.
 */
export const ensureDraftOrder = async (
  accessToken: string,
  state: POSState,
  derived: POSDerived,
  actorId: string,
  existingOrderId?: string,
): Promise<EnsureDraftOrderResult> => {
  const existingId = existingOrderId?.trim();

  if (existingId && !needsServerLineSync(state.orderItems)) {
    try {
      const idempotencyKey = createIdempotencyKey();
      const payload = buildSalePayload({
        state,
        derived,
        actorId,
        intent: 'DRAFT',
        idempotencyKey,
      });
      await updateSaleOrder(accessToken, existingId, payload);
      return {
        orderId: existingId,
        orderItems: state.orderItems,
        idempotencyKey,
      };
    } catch (error) {
      const status = getSaleApiErrorStatus(error);
      if (status !== 404 && status !== 405) {
        throw error;
      }
    }
    return { orderId: existingId, orderItems: state.orderItems };
  }

  if (existingId && needsServerLineSync(state.orderItems)) {
    try {
      const idempotencyKey = createIdempotencyKey();
      const payload = buildSalePayload({
        state,
        derived,
        actorId,
        intent: 'DRAFT',
        idempotencyKey,
      });
      const orderResponse = await updateSaleOrder(
        accessToken,
        existingId,
        payload,
      );
      const parsed = parseDraftOrderResponse(
        orderResponse,
        state.orderItems,
        existingId,
      );
      return { ...parsed, idempotencyKey };
    } catch (error) {
      const status = getSaleApiErrorStatus(error);
      if (status !== 404 && status !== 405) {
        throw error;
      }
    }
    return { orderId: existingId, orderItems: state.orderItems };
  }

  let lastError: unknown;

  for (let attempt = 0; attempt < INVOICE_ID_RETRY_ATTEMPTS; attempt += 1) {
    if (attempt > 0) {
      await delay(RETRY_BASE_DELAY_MS * attempt);
    }

    const idempotencyKey = createIdempotencyKey();
    const payload = buildSalePayload({
      state,
      derived,
      actorId,
      intent: 'DRAFT',
      idempotencyKey,
    });

    try {
      const orderResponse = await createSaleOrder(accessToken, payload);
      const parsed = parseDraftOrderResponse(orderResponse, state.orderItems);
      return { ...parsed, idempotencyKey };
    } catch (error) {
      lastError = error;
      if (
        isInvoiceIdConflictError(error) &&
        attempt < INVOICE_ID_RETRY_ATTEMPTS - 1
      ) {
        continue;
      }
      throw error;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Failed to create draft order.');
};

export type FinalizeSaleOrderOptions = {
  payments: SplitPaymentLine[];
  method?: PaymentMethod;
  existingOrderId?: string;
  idempotencyKey?: string;
};

/**
 * Finalizes a sale: PATCH an existing server draft (KOT / submit) or POST a new order.
 * Retries POST on transient unique-invoice-id conflicts.
 */
export const finalizeSaleOrder = async (
  accessToken: string,
  state: POSState,
  derived: POSDerived,
  actorId: string,
  options: FinalizeSaleOrderOptions,
): Promise<unknown> => {
  const existingId = options.existingOrderId?.trim();
  const canPatchExisting = Boolean(
    existingId && !existingId.startsWith('local-'),
  );

  const buildFinalPayload = (idempotencyKey: string) =>
    buildSalePayload({
      payments: options.payments,
      method: options.method,
      state,
      derived,
      actorId,
      intent: 'FINAL',
      idempotencyKey,
    });

  if (canPatchExisting && existingId) {
    try {
      const payload = buildFinalPayload(
        options.idempotencyKey?.trim() || createIdempotencyKey(),
      );
      return await updateSaleOrder(accessToken, existingId, payload);
    } catch (error) {
      const status = getSaleApiErrorStatus(error);
      if (status !== 404 && status !== 405) {
        throw error;
      }
    }
  }
  void canPatchExisting;

  let lastError: unknown;
  // One key for every attempt of this sale: if a response is lost on a bad
  // network, pressing Pay again returns the committed order instead of
  // creating a duplicate. A failed attempt rolls back, so reuse is safe.
  // When a server order exists its key belongs to that order, so use a new one.
  const createKey =
    (!canPatchExisting && options.idempotencyKey?.trim()) ||
    createIdempotencyKey();

  for (let attempt = 0; attempt < INVOICE_ID_RETRY_ATTEMPTS; attempt += 1) {
    if (attempt > 0) {
      await delay(RETRY_BASE_DELAY_MS * attempt);
    }

    const payload = buildFinalPayload(createKey);

    try {
      return await createSaleOrder(accessToken, payload);
    } catch (error) {
      lastError = error;
      if (
        isInvoiceIdConflictError(error) &&
        attempt < INVOICE_ID_RETRY_ATTEMPTS - 1
      ) {
        continue;
      }
      throw error;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Failed to finalize sale.');
};

export const syncCartLinesWithServer = (
  cartItems: OrderItem[],
  serverLines: Record<string, unknown>[],
): OrderItem[] => {
  if (serverLines.length === 0) return cartItems;

  const used = new Set<number>();

  return cartItems.map((cartLine) => {
    const menuId = cartLine.menuItemId?.trim();
    const matchIndex = serverLines.findIndex((row, index) => {
      if (used.has(index)) return false;
      const apiLine = mapApiOrderLineToCart(row);
      const rowMenuId = pickMenuItemIdFromOrderLine(row);
      return (
        (menuId && (rowMenuId === menuId || apiLine.menuItemId === menuId)) ||
        apiLine.id === cartLine.serverOrderLineId
      );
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
  printedLineIds: string[],
): OrderItem[] => {
  const printed = new Set(
    printedLineIds.map((id) => id.trim()).filter(Boolean),
  );
  return items.map((item) => {
    const serverId = item.serverOrderLineId?.trim();
    if (serverId && printed.has(serverId)) {
      return { ...item, kotPrinted: true };
    }
    return item;
  });
};
