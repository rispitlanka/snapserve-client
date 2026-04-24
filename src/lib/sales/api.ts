import { AUTH_API_BASE_URL } from "@/lib/auth/constants";

const authHeaders = (accessToken: string) => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${accessToken}`,
});

const unwrapPayload = (raw: unknown): unknown => {
  if (!raw || typeof raw !== "object") return raw;
  const body = raw as Record<string, unknown>;
  if ("data" in body && body.data !== undefined) return body.data;
  return raw;
};

const getListFromPayload = (raw: unknown): Array<Record<string, unknown>> => {
  const unwrapped = unwrapPayload(raw);
  if (Array.isArray(unwrapped)) return unwrapped as Array<Record<string, unknown>>;
  if (!unwrapped || typeof unwrapped !== "object") return [];
  const body = unwrapped as Record<string, unknown>;
  const candidates = [body.data, body.items, body.results, body.orders, body.sales];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate as Array<Record<string, unknown>>;
  }
  return [];
};

const getJson = async (accessToken: string, path: string): Promise<unknown> => {
  const response = await fetch(`${AUTH_API_BASE_URL}${path}`, {
    method: "GET",
    headers: authHeaders(accessToken),
    credentials: "omit",
  });
  const text = (await response.text()).trim();
  if (!response.ok) {
    throw new Error(text || `Request failed (${response.status})`);
  }
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
};

const resolveObject = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
};

const getTrimmedString = (record: Record<string, unknown>, keys: string[]): string => {
  for (const key of keys) {
    const v = record[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
};

/** Payment method label for a sale row (same field shapes as order details). */
const resolvePaymentMethodLabel = (order: Record<string, unknown>): string => {
  const direct = getTrimmedString(order, ["paymentMethod", "payment_method"]);
  if (direct) return direct;

  const nested = resolveObject(order.order);
  if (nested) {
    const nestedDirect = getTrimmedString(nested, ["paymentMethod", "payment_method"]);
    if (nestedDirect) return nestedDirect;
    const payments = nested.payments;
    if (Array.isArray(payments) && payments[0]) {
      const first = resolveObject(payments[0]);
      if (first) return getTrimmedString(first, ["method", "type", "paymentMethod", "payment_method"]);
    }
  }

  const payments = order.payments;
  if (Array.isArray(payments) && payments[0]) {
    const first = resolveObject(payments[0]);
    if (first) return getTrimmedString(first, ["method", "type", "paymentMethod", "payment_method"]);
  }

  return "";
};

const rowNetAmount = (row: Record<string, unknown>): number => {
  const candidates = [row.netAmount, row.net_amount, row.totalAmount, row.total, row.amount, row.grandTotal];
  for (const c of candidates) {
    if (typeof c === "number" && Number.isFinite(c)) return c;
    if (typeof c === "string" && c.trim()) {
      const n = Number(c);
      if (Number.isFinite(n)) return n;
    }
  }
  return 0;
};

const rowTimestampMs = (row: Record<string, unknown>): number | null => {
  const raw = row.invoiceDate ?? row.createdAt ?? row.created_at ?? row.orderDate ?? row.date;
  if (typeof raw === "string" && raw.trim()) {
    const t = Date.parse(raw);
    return Number.isFinite(t) ? t : null;
  }
  return null;
};

const sameLocalCalendarDay = (aMs: number, bMs: number) => {
  const a = new Date(aMs);
  const b = new Date(bMs);
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
};

const isLikelyVoided = (row: Record<string, unknown>) => {
  const s = String(row.status ?? row.orderStatus ?? "").toLowerCase();
  return s.includes("void") || s.includes("cancel");
};

/**
 * When the dedicated “today payments” API is missing (404), approximate the summary cards
 * from loaded sales rows (same keys as backend summary when available).
 */
export const derivePaymentSummaryFromSalesRows = (
  rows: Array<Record<string, unknown>>
): Record<string, unknown> => {
  const now = Date.now();
  const todayRows = rows.filter((row) => {
    const ts = rowTimestampMs(row);
    return ts !== null && sameLocalCalendarDay(ts, now);
  });
  const scoped = todayRows.length > 0 ? todayRows : rows;

  let paymentReceived = 0;
  let cashPayment = 0;
  let cardPayment = 0;
  let bankTransfer = 0;
  let creditSales = 0;

  for (const row of scoped) {
    if (isLikelyVoided(row)) continue;
    const amt = rowNetAmount(row);
    if (amt <= 0) continue;

    paymentReceived += amt;
    const m = resolvePaymentMethodLabel(row).toLowerCase();

    if (!m) continue;

    if (m.includes("cash")) cashPayment += amt;
    else if (
      m.includes("card") ||
      m.includes("debit") ||
      m.includes("visa") ||
      m.includes("master") ||
      m.includes("amex")
    )
      cardPayment += amt;
    else if (
      m.includes("bank") ||
      m.includes("transfer") ||
      m.includes("upi") ||
      m.includes("neft") ||
      m.includes("imps") ||
      m.includes("rtgs")
    )
      bankTransfer += amt;
    else if (
      m.includes("credit") ||
      m.includes("on account") ||
      m.includes("due") ||
      m.includes("pay later") ||
      m.includes("account sale")
    )
      creditSales += amt;
  }

  return {
    paymentReceived,
    cashPayment,
    cardPayment,
    bankTransfer,
    creditSales,
  };
};

/** Today’s payment breakdown (amounts). Returns null if no backend route matches. */
export const fetchTodayPaymentSummary = async (
  accessToken: string
): Promise<Record<string, unknown> | null> => {
  const paths = ["/orders/today-payment-summary", "/orders/today-payments-summary"];

  for (const path of paths) {
    try {
      const raw = await getJson(accessToken, path);
      const data = unwrapPayload(raw);
      if (data && typeof data === "object" && !Array.isArray(data)) {
        return data as Record<string, unknown>;
      }
    } catch {
      // try next path
    }
  }

  return null;
};

/** Prefer `/orders/sales`; falls back to `/orders` if needed. */
export const fetchOrderSalesRows = async (accessToken: string): Promise<Array<Record<string, unknown>>> => {
  const fallbacks = ["/orders", "/orders?limit=500"];
  let lastError = "Failed to load sales.";

  try {
    const raw = await getJson(accessToken, "/orders/sales");
    return getListFromPayload(raw);
  } catch (error) {
    lastError = error instanceof Error ? error.message : lastError;
  }

  for (const path of fallbacks) {
    try {
      const raw = await getJson(accessToken, path);
      return getListFromPayload(raw);
    } catch (error) {
      lastError = error instanceof Error ? error.message : lastError;
    }
  }

  throw new Error(lastError);
};

export const createSaleOrder = async (
  accessToken: string,
  payload: Record<string, unknown>
): Promise<unknown> => {
  const endpoints = ["/orders"];
  let lastError = "Failed to create sale.";

  for (const path of endpoints) {
    try {
      const response = await fetch(`${AUTH_API_BASE_URL}${path}`, {
        method: "POST",
        credentials: "omit",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        const text = (await response.text()).trim();
        if (!text) return null;
        try {
          return JSON.parse(text) as unknown;
        } catch {
          return text;
        }
      }

      const text = (await response.text()).trim();
      const isRouteMissing = response.status === 404 || response.status === 405;
      if (text) lastError = text;

      // Only try the next endpoint when this route does not exist.
      // For validation/auth/business errors, stop immediately and show that message.
      if (!isRouteMissing) {
        throw new Error(lastError || `Request failed (${response.status})`);
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : lastError;
      // Network/runtime errors should not be silently retried across endpoints.
      // They usually indicate connectivity/session issues rather than route mismatch.
      throw new Error(lastError);
    }
  }

  throw new Error(lastError);
};

export const printOrderKOT = async (
  accessToken: string,
  orderId: string,
  orderLineIds: string[]
): Promise<unknown> => {
  const response = await fetch(`${AUTH_API_BASE_URL}/orders/${encodeURIComponent(orderId)}/kot/print`, {
    method: "PATCH",
    credentials: "omit",
    headers: authHeaders(accessToken),
    body: JSON.stringify({ orderLineIds }),
  });

  const text = (await response.text()).trim();
  if (!response.ok) {
    throw new Error(text || `Request failed (${response.status})`);
  }

  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
};

export const closeOrderBill = async (
  accessToken: string,
  orderId: string,
  force = false
): Promise<unknown> => {
  const response = await fetch(`${AUTH_API_BASE_URL}/orders/${encodeURIComponent(orderId)}/close`, {
    method: "PATCH",
    credentials: "omit",
    headers: authHeaders(accessToken),
    body: JSON.stringify({ force }),
  });

  const text = (await response.text()).trim();
  if (!response.ok) {
    throw new Error(text || `Request failed (${response.status})`);
  }

  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
};
