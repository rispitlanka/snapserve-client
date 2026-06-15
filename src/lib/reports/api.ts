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

const toNumber = (value: unknown): number => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
};

const getString = (record: Record<string, unknown>, keys: string[], fallback = ""): string => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return fallback;
};

const parseReportError = (text: string, status: number): string => {
  let message = text || `Request failed (${status})`;
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const rawMessage = parsed.message ?? parsed.error ?? parsed.detail;
    if (typeof rawMessage === "string" && rawMessage.trim()) message = rawMessage;
  } catch {
    // use default message
  }
  return message;
};

const fetchReportJson = async (accessToken: string, path: string): Promise<unknown> => {
  const response = await fetch(`${AUTH_API_BASE_URL}${path}`, {
    method: "GET",
    headers: authHeaders(accessToken),
    credentials: "omit",
    cache: "no-store",
  });

  const text = (await response.text()).trim();
  if (!response.ok) {
    throw new Error(parseReportError(text, response.status));
  }

  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error("Invalid report response.");
  }
};

export type SalesReportParams = {
  registerId: string;
  startDate: string;
  endDate: string;
};

export type SalesReportResponse = {
  registerId: string;
  registerName: string;
  startDate: string;
  endDate: string;
  totalOrders: number;
  totalSales: number;
  totalRefunds: number;
  netSales: number;
  creditSales: number;
  sales: Array<Record<string, unknown>>;
};

const normalizeSalesReport = (raw: unknown): SalesReportResponse => {
  const body =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (unwrapPayload(raw) as Record<string, unknown>)
      : {};

  const salesRaw = body.sales;
  const sales = Array.isArray(salesRaw)
    ? (salesRaw as Array<Record<string, unknown>>)
    : [];

  return {
    registerId: getString(body, ["registerId", "register_id"]),
    registerName: getString(body, ["registerName", "register_name"], "Register"),
    startDate: getString(body, ["startDate", "start_date"]),
    endDate: getString(body, ["endDate", "end_date"]),
    totalOrders: Math.max(0, Math.trunc(toNumber(body.totalOrders ?? body.total_orders))),
    totalSales: toNumber(body.totalSales ?? body.total_sales),
    totalRefunds: toNumber(body.totalRefunds ?? body.total_refunds),
    netSales: toNumber(body.netSales ?? body.net_sales),
    creditSales: toNumber(body.creditSales ?? body.credit_sales),
    sales,
  };
};

/** GET /reports/sales?registerId=&startDate=&endDate= */
export const fetchSalesReport = async (
  accessToken: string,
  params: SalesReportParams
): Promise<SalesReportResponse> => {
  const query = new URLSearchParams({
    registerId: params.registerId.trim(),
    startDate: params.startDate.trim(),
    endDate: params.endDate.trim(),
  });

  const raw = await fetchReportJson(accessToken, `/reports/sales?${query.toString()}`);
  return normalizeSalesReport(raw);
};

export type CustomerSalesReportParams = {
  customerId: string;
  startDate: string;
  endDate: string;
};

export type CustomerSalesReportResponse = {
  customerId: string;
  customerName: string;
  customerMobile: string;
  startDate: string;
  endDate: string;
  totalOrders: number;
  totalSales: number;
  totalRefunds: number;
  netSales: number;
  creditSales: number;
  totalCashPayments: number;
  totalCardPayments: number;
  totalBankPayments: number;
  orders: Array<Record<string, unknown>>;
};

const normalizeCustomerSalesReport = (raw: unknown): CustomerSalesReportResponse => {
  const body =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (unwrapPayload(raw) as Record<string, unknown>)
      : {};

  const ordersRaw = body.orders ?? body.sales;
  const orders = Array.isArray(ordersRaw)
    ? (ordersRaw as Array<Record<string, unknown>>)
    : [];

  return {
    customerId: getString(body, ["customerId", "customer_id"]),
    customerName: getString(body, ["customerName", "customer_name"], "Customer"),
    customerMobile: getString(body, ["customerMobile", "customer_mobile", "mobile"]),
    startDate: getString(body, ["startDate", "start_date"]),
    endDate: getString(body, ["endDate", "end_date"]),
    totalOrders: Math.max(0, Math.trunc(toNumber(body.totalOrders ?? body.total_orders))),
    totalSales: toNumber(body.totalSales ?? body.total_sales),
    totalRefunds: toNumber(body.totalRefunds ?? body.total_refunds),
    netSales: toNumber(body.netSales ?? body.net_sales),
    creditSales: toNumber(body.creditSales ?? body.credit_sales),
    totalCashPayments: toNumber(body.totalCashPayments ?? body.total_cash_payments),
    totalCardPayments: toNumber(body.totalCardPayments ?? body.total_card_payments),
    totalBankPayments: toNumber(body.totalBankPayments ?? body.total_bank_payments),
    orders,
  };
};

/** GET /reports/customer-sales?customerId=&startDate=&endDate= */
export const fetchCustomerSalesReport = async (
  accessToken: string,
  params: CustomerSalesReportParams
): Promise<CustomerSalesReportResponse> => {
  const query = new URLSearchParams({
    customerId: params.customerId.trim(),
    startDate: params.startDate.trim(),
    endDate: params.endDate.trim(),
  });

  const raw = await fetchReportJson(accessToken, `/reports/customer-sales?${query.toString()}`);
  return normalizeCustomerSalesReport(raw);
};
