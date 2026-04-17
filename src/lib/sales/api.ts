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

/** Today’s payment breakdown (amounts). Shape may vary by backend version. */
export const fetchTodayPaymentSummary = async (
  accessToken: string
): Promise<Record<string, unknown> | null> => {
  const paths = ["/orders/today-payments-summary", "/orders/today-payment-summary"];
  let lastError = "Failed to load today payment summary.";

  for (const path of paths) {
    try {
      const raw = await getJson(accessToken, path);
      const data = unwrapPayload(raw);
      if (data && typeof data === "object" && !Array.isArray(data)) {
        return data as Record<string, unknown>;
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : lastError;
    }
  }

  throw new Error(lastError);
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

export const createSaleOrder = async (accessToken: string, payload: Record<string, unknown>) => {
  const endpoints = ["/orders", "/sales/orders"];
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

      if (response.ok) return;

      const text = (await response.text()).trim();
      if (text) lastError = text;
    } catch (error) {
      lastError = error instanceof Error ? error.message : lastError;
    }
  }

  throw new Error(lastError);
};
