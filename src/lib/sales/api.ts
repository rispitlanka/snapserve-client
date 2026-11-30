import { AUTH_API_BASE_URL } from '@/lib/auth/constants';
import { redirectIfAuthSessionEnded } from '@/lib/auth/session';
import { parseApiErrorMessage, SaleApiError } from './api-errors';

const authHeaders = (accessToken: string) => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${accessToken}`,
});

const unwrapPayload = (raw: unknown): unknown => {
  if (!raw || typeof raw !== 'object') return raw;
  const body = raw as Record<string, unknown>;
  if ('data' in body && body.data !== undefined) return body.data;
  return raw;
};

const getTrimmedString = (
  record: Record<string, unknown>,
  keys: string[],
): string => {
  for (const key of keys) {
    const v = record[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
};

const getListFromPayload = (raw: unknown): Array<Record<string, unknown>> => {
  const unwrapped = unwrapPayload(raw);
  if (Array.isArray(unwrapped))
    return unwrapped as Array<Record<string, unknown>>;
  if (!unwrapped || typeof unwrapped !== 'object') return [];
  const body = unwrapped as Record<string, unknown>;
  const candidates = [
    body.data,
    body.items,
    body.results,
    body.orders,
    body.sales,
    body.clearedOrders,
  ];
  for (const candidate of candidates) {
    if (Array.isArray(candidate))
      return candidate as Array<Record<string, unknown>>;
  }
  // GET /registers/current-account/orders may return one invoice object (not an array).
  if (typeof body.id === 'string' && body.order != null) {
    return [body];
  }
  return [];
};

const getJson = async (accessToken: string, path: string): Promise<unknown> => {
  const response = await fetch(`${AUTH_API_BASE_URL}${path}`, {
    method: 'GET',
    headers: authHeaders(accessToken),
    credentials: 'omit',
  });
  const text = (await response.text()).trim();
  if (!response.ok) {
    redirectIfAuthSessionEnded(response.status, text);
    throw new Error(text || `Request failed (${response.status})`);
  }
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
};

export type TopSellingItem = {
  rank: number;
  menuItemId: string;
  menuItemName: string;
  totalQuantitySold: number;
  totalRevenue: number;
};

type FetchTopSellingItemsParams = {
  startDate: string;
  endDate: string;
  limit?: number;
};

const resolveObject = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
};

const getOrderId = (order: Record<string, unknown>): string =>
  getTrimmedString(order, [
    'id',
    'saleOrderId',
    'sale_order_id',
    'orderId',
    'order_id',
    'invoiceId',
    'invoice_id',
  ]);

const getOrderRecordRoots = (
  order: Record<string, unknown>,
): Record<string, unknown>[] =>
  [
    order,
    resolveObject(order.order),
    resolveObject(order.data),
    resolveObject(resolveObject(order.data)?.order),
  ].filter((node): node is Record<string, unknown> => Boolean(node));

const getTableId = (order: Record<string, unknown>): string => {
  for (const root of getOrderRecordRoots(order)) {
    const nested = resolveObject(root.table);
    const id =
      getTrimmedString(root, ['tableId', 'table_id']) ||
      getTrimmedString(nested ?? {}, ['id', 'tableId', 'table_id']);
    if (id) return id;
  }
  return '';
};

const getOrderTimestampMs = (order: Record<string, unknown>): number => {
  const raw =
    getTrimmedString(order, [
      'updatedAt',
      'updated_at',
      'createdAt',
      'created_at',
      'invoiceDate',
      'orderDate',
      'date',
    ]) || '';
  const ts = raw ? Date.parse(raw) : NaN;
  return Number.isFinite(ts) ? ts : 0;
};

const isClosedLifecycleStatus = (statusUpper: string): boolean => {
  if (!statusUpper) return false;
  return (
    statusUpper.includes('CLOSE') ||
    statusUpper.includes('CLOSED') ||
    statusUpper.includes('VOID') ||
    statusUpper.includes('CANCEL') ||
    statusUpper.includes('WASTE') ||
    statusUpper.includes('REFUND')
  );
};

const isOpenOrderRecord = (order: Record<string, unknown>): boolean => {
  const lifecycle = getTrimmedString(order, [
    'status',
    'orderStatus',
    'order_status',
  ]).toUpperCase();
  if (isClosedLifecycleStatus(lifecycle)) return false;
  return true;
};

/** Table is held only for unpaid drafts, not after cash/card/bank/credit payment. */
const isUnpaidTableOccupancy = (order: Record<string, unknown>): boolean => {
  const payment = getTrimmedString(order, [
    'paymentStatus',
    'payment_status',
  ]).toUpperCase();
  return !payment || payment === 'PENDING';
};

/** Payment method label for a sale row (same field shapes as order details). */
const resolvePaymentMethodLabel = (order: Record<string, unknown>): string => {
  const direct = getTrimmedString(order, ['paymentMethod', 'payment_method']);
  if (direct) return direct;

  const nested = resolveObject(order.order);
  if (nested) {
    const nestedDirect = getTrimmedString(nested, [
      'paymentMethod',
      'payment_method',
    ]);
    if (nestedDirect) return nestedDirect;
    const payments = nested.payments;
    if (Array.isArray(payments) && payments[0]) {
      const first = resolveObject(payments[0]);
      if (first)
        return getTrimmedString(first, [
          'method',
          'type',
          'paymentMethod',
          'payment_method',
        ]);
    }
  }

  const payments = order.payments;
  if (Array.isArray(payments) && payments[0]) {
    const first = resolveObject(payments[0]);
    if (first)
      return getTrimmedString(first, [
        'method',
        'type',
        'paymentMethod',
        'payment_method',
      ]);
  }

  return '';
};

const rowNetAmount = (row: Record<string, unknown>): number => {
  const candidates = [
    row.netAmount,
    row.net_amount,
    row.totalAmount,
    row.total,
    row.amount,
    row.grandTotal,
  ];
  for (const c of candidates) {
    if (typeof c === 'number' && Number.isFinite(c)) return c;
    if (typeof c === 'string' && c.trim()) {
      const n = Number(c);
      if (Number.isFinite(n)) return n;
    }
  }
  return 0;
};

const rowTimestampMs = (row: Record<string, unknown>): number | null => {
  const raw =
    row.invoiceDate ??
    row.createdAt ??
    row.created_at ??
    row.orderDate ??
    row.date;
  if (typeof raw === 'string' && raw.trim()) {
    const t = Date.parse(raw);
    return Number.isFinite(t) ? t : null;
  }
  return null;
};

const sameLocalCalendarDay = (aMs: number, bMs: number) => {
  const a = new Date(aMs);
  const b = new Date(bMs);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
};

const isLikelyVoided = (row: Record<string, unknown>) => {
  const s = String(row.status ?? row.orderStatus ?? '').toLowerCase();
  const nested = resolveObject(row.order);
  const nestedStatus = nested
    ? String(nested.status ?? nested.orderStatus ?? '').toLowerCase()
    : '';
  return (
    s.includes('void') ||
    s.includes('cancel') ||
    nestedStatus.includes('void') ||
    nestedStatus.includes('cancel')
  );
};

const parseMoneyAmount = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return 0;
};

type PaymentLine = { method: string; amount: number };

const collectPaymentLines = (row: Record<string, unknown>): PaymentLine[] => {
  const nested = resolveObject(row.order);
  const roots: Record<string, unknown>[] = nested ? [nested, row] : [row];
  for (const root of roots) {
    const payments = root.payments;
    if (!Array.isArray(payments)) continue;
    const lines: PaymentLine[] = [];
    for (const entry of payments) {
      const o = resolveObject(entry);
      if (!o) continue;
      const method = getTrimmedString(o, [
        'method',
        'type',
        'paymentMethod',
        'payment_method',
      ]);
      const amount = parseMoneyAmount(
        o.amount ?? o.paymentAmount ?? o.payment_amount,
      );
      if (method && amount > 0) lines.push({ method, amount });
    }
    if (lines.length > 0) return lines;
  }
  return [];
};

const bucketForPaymentLine = (
  methodUpper: string,
): 'cash' | 'card' | 'bank' | 'credit' => {
  const u = methodUpper.trim().toUpperCase();
  if (u === 'CASH') return 'cash';
  if (u === 'CARD') return 'card';
  if (u === 'BANK') return 'bank';
  return 'cash';
};

/**
 * When the dedicated “today payments” API is missing (404), approximate the summary cards
 * from loaded sales rows (same keys as backend summary when available).
 */
export const derivePaymentSummaryFromSalesRows = (
  rows: Array<Record<string, unknown>>,
  options?: { scope?: 'today' | 'all' },
): Record<string, unknown> => {
  const scopeMode = options?.scope ?? 'today';
  const scoped =
    scopeMode === 'all'
      ? rows
      : (() => {
          const now = Date.now();
          const todayRows = rows.filter((row) => {
            const ts = rowTimestampMs(row);
            return ts !== null && sameLocalCalendarDay(ts, now);
          });
          return todayRows.length > 0 ? todayRows : rows;
        })();

  let paymentReceived = 0;
  let cashPayment = 0;
  let cardPayment = 0;
  let bankTransfer = 0;
  let creditSales = 0;
  let voidAmount = 0;
  let totalRefunds = 0;

  for (const row of scoped) {
    if (isLikelyVoided(row)) {
      // Accumulate voided row amounts separately
      voidAmount += rowNetAmount(row);
      continue;
    }

    const lines = collectPaymentLines(row);

    if (lines.length > 0) {
      let lineSum = 0;
      for (const line of lines) {
        const { amount, method } = line;
        lineSum += amount;
        const bucket = bucketForPaymentLine(method.toUpperCase());
        if (bucket === 'cash') cashPayment += amount;
        else if (bucket === 'card') cardPayment += amount;
        else if (bucket === 'bank') bankTransfer += amount;
        else creditSales += amount;
      }
      if (lineSum > 0) paymentReceived += lineSum;
      continue;
    }
    // Aggregate returned/refund amounts when present on the row or its nested order/lines
    const returnedCandidates = [
      row.returnedAmount,
      row.returned_amount,
      row.returnAmount,
      row.return_amount,
      (resolveObject(row.order) ?? {})?.returnedAmount,
      (resolveObject(row.order) ?? {})?.returned_amount,
      (resolveObject(row.order) ?? {})?.returnAmount,
      (resolveObject(row.order) ?? {})?.return_amount,
    ];

    for (const cand of returnedCandidates) {
      const r = parseMoneyAmount(cand);
      if (r > 0) {
        totalRefunds += r;
        break;
      }
    }

    // Also check per-line returned amounts (if any lines include monetary returnedAmount)
    const maybeLines = Array.isArray(row.lines)
      ? row.lines
      : Array.isArray((resolveObject(row.order) ?? {}).lines)
        ? (resolveObject(row.order) ?? {}).lines
        : null;
    if (Array.isArray(maybeLines)) {
      for (const l of maybeLines) {
        const lineObj = resolveObject(l);
        if (!lineObj) continue;
        const lr = parseMoneyAmount(
          lineObj.returnedAmount ??
            lineObj.returned_amount ??
            lineObj.returnAmount ??
            lineObj.return_amount,
        );
        if (lr > 0) totalRefunds += lr;
      }
    }

    const amt = rowNetAmount(row);
    if (amt <= 0) continue;

    paymentReceived += amt;
    const m = resolvePaymentMethodLabel(row).toLowerCase();

    if (!m) continue;

    if (m.includes('cash')) cashPayment += amt;
    else if (
      m.includes('card') ||
      m.includes('debit') ||
      m.includes('visa') ||
      m.includes('master') ||
      m.includes('amex')
    )
      cardPayment += amt;
    else if (
      m.includes('bank') ||
      m.includes('transfer') ||
      m.includes('upi') ||
      m.includes('neft') ||
      m.includes('imps') ||
      m.includes('rtgs')
    )
      bankTransfer += amt;
    else if (
      m.includes('credit') ||
      m.includes('on account') ||
      m.includes('due') ||
      m.includes('pay later') ||
      m.includes('account sale')
    )
      creditSales += amt;
  }

  return {
    paymentReceived,
    cashPayment,
    cardPayment,
    bankTransfer,
    creditSales,
    voidAmount,
    totalRefunds,
  };
};

export type DashboardDateRangeParams = {
  startDate: string;
  endDate: string;
};

export type DashboardMonthlySalesPoint = {
  month: string;
  label: string;
  cashPayment: number;
  cardPayment: number;
  bankTransfer: number;
  creditSales: number;
  totalSales: number;
};

export type DashboardSummary = {
  startDate: string;
  endDate: string;
  totalSales: number;
  totalExpenses: number;
  totalPurchases: number;
  totalCreditFutureSettlement: number;
  netProfit: number;
  monthlySalesSummary: DashboardMonthlySalesPoint[];
};

export type DashboardPaymentSummary = {
  startDate: string;
  endDate: string;
  paymentReceived: number;
  totalRefunds: number;
  totalVoided: number;
  cashPayment: number;
  cardPayment: number;
  bankTransfer: number;
  creditSales: number;
  creditSettlement: number;
};

export const toDateInputValue = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const fetchDashboardRecord = async (
  accessToken: string,
  path: string,
): Promise<Record<string, unknown> | null> => {
  try {
    const response = await fetch(`${AUTH_API_BASE_URL}${path}`, {
      method: 'GET',
      headers: authHeaders(accessToken),
      credentials: 'omit',
    });
    if (!response.ok) return null;
    const text = (await response.text()).trim();
    if (!text) return null;
    const raw = JSON.parse(text) as unknown;
    const data = unwrapPayload(raw);
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      return data as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
};

const readMoneyField = (
  record: Record<string, unknown>,
  keys: string[],
): number => {
  for (const key of keys) {
    if (record[key] !== undefined && record[key] !== null) {
      return parseMoneyAmount(record[key]);
    }
  }
  return 0;
};

const normalizeMonthlySalesSummary = (
  raw: unknown,
): DashboardMonthlySalesPoint[] => {
  if (!Array.isArray(raw)) return [];

  return raw
    .map((entry) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry))
        return null;
      const row = entry as Record<string, unknown>;
      const month = getTrimmedString(row, ['month']);
      const label = getTrimmedString(row, ['label']);
      if (!month && !label) return null;
      return {
        month,
        label: label || month,
        cashPayment: readMoneyField(row, ['cashPayment', 'cash_payment']),
        cardPayment: readMoneyField(row, ['cardPayment', 'card_payment']),
        bankTransfer: readMoneyField(row, ['bankTransfer', 'bank_transfer']),
        creditSales: readMoneyField(row, ['creditSales', 'credit_sales']),
        totalSales: readMoneyField(row, ['totalSales', 'total_sales']),
      };
    })
    .filter((point): point is DashboardMonthlySalesPoint => point !== null);
};

/** GET /dashboard/summary?startDate=&endDate= */
export const fetchDashboardSummary = async (
  accessToken: string,
  params: DashboardDateRangeParams,
): Promise<DashboardSummary | null> => {
  const query = new URLSearchParams({
    startDate: params.startDate,
    endDate: params.endDate,
  });
  const data = await fetchDashboardRecord(
    accessToken,
    `/dashboard/summary?${query.toString()}`,
  );
  if (!data) return null;

  return {
    startDate:
      getTrimmedString(data, ['startDate', 'start_date']) || params.startDate,
    endDate: getTrimmedString(data, ['endDate', 'end_date']) || params.endDate,
    totalSales: readMoneyField(data, ['totalSales', 'total_sales']),
    totalExpenses: readMoneyField(data, ['totalExpenses', 'total_expenses']),
    totalPurchases: readMoneyField(data, ['totalPurchases', 'total_purchases']),
    totalCreditFutureSettlement: readMoneyField(data, [
      'totalCreditFutureSettlement',
      'total_credit_future_settlement',
    ]),
    netProfit: readMoneyField(data, ['netProfit', 'net_profit']),
    monthlySalesSummary: normalizeMonthlySalesSummary(
      data.monthlySalesSummary ?? data.monthly_sales_summary,
    ),
  };
};

/** GET /dashboard/payment-summary?startDate=&endDate= */
export const fetchDashboardPaymentSummary = async (
  accessToken: string,
  params: DashboardDateRangeParams,
): Promise<DashboardPaymentSummary | null> => {
  const query = new URLSearchParams({
    startDate: params.startDate,
    endDate: params.endDate,
  });
  const data = await fetchDashboardRecord(
    accessToken,
    `/dashboard/payment-summary?${query.toString()}`,
  );
  if (!data) return null;

  return {
    startDate:
      getTrimmedString(data, ['startDate', 'start_date']) || params.startDate,
    endDate: getTrimmedString(data, ['endDate', 'end_date']) || params.endDate,
    paymentReceived: readMoneyField(data, [
      'paymentReceived',
      'payment_received',
    ]),
    totalRefunds: readMoneyField(data, [
      'totalRefunds',
      'total_refunds',
      'refundAmount',
      'refund_amount',
    ]),
    totalVoided: readMoneyField(data, [
      'totalVoided',
      'total_voided',
      'voidAmount',
      'void_amount',
    ]),
    cashPayment: readMoneyField(data, ['cashPayment', 'cash_payment', 'cash']),
    cardPayment: readMoneyField(data, ['cardPayment', 'card_payment', 'card']),
    bankTransfer: readMoneyField(data, [
      'bankTransfer',
      'bank_transfer',
      'bank',
    ]),
    creditSales: readMoneyField(data, [
      'creditSales',
      'credit_sales',
      'credit',
    ]),
    creditSettlement: readMoneyField(data, [
      'creditSettlement',
      'credit_settlement',
    ]),
  };
};

const dashboardPaymentSummaryToRecord = (
  summary: DashboardPaymentSummary,
): Record<string, unknown> => ({
  startDate: summary.startDate,
  endDate: summary.endDate,
  paymentReceived: summary.paymentReceived,
  totalRefunds: summary.totalRefunds,
  totalVoided: summary.totalVoided,
  cashPayment: summary.cashPayment,
  cardPayment: summary.cardPayment,
  bankTransfer: summary.bankTransfer,
  creditSales: summary.creditSales,
  creditSettlement: summary.creditSettlement,
});

export type FetchPaymentSummaryOptions = {
  /** Skip admin-only `/dashboard/payment-summary` (cashier sessions). */
  skipDashboard?: boolean;
};

/** Payment breakdown for a date range. Returns null if no backend route matches. */
export const fetchPaymentSummary = async (
  accessToken: string,
  params: DashboardDateRangeParams,
  options?: FetchPaymentSummaryOptions,
): Promise<Record<string, unknown> | null> => {
  if (!options?.skipDashboard) {
    const dashboard = await fetchDashboardPaymentSummary(accessToken, params);
    if (dashboard) return dashboardPaymentSummaryToRecord(dashboard);
  }

  const isTodayOnly =
    params.startDate === params.endDate &&
    params.startDate === toDateInputValue(new Date());

  if (!isTodayOnly) return null;

  const paths = [
    '/registers/current-account-today-payment-summary',
    '/orders/today-payments-summary',
  ];

  for (const path of paths) {
    try {
      const raw = await getJson(accessToken, path);
      const data = unwrapPayload(raw);
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        return data as Record<string, unknown>;
      }
    } catch {
      // try next path
    }
  }

  return null;
};

/** @deprecated Use fetchPaymentSummary with today's date range. */
export const fetchTodayPaymentSummary = async (
  accessToken: string,
): Promise<Record<string, unknown> | null> => {
  const today = toDateInputValue(new Date());
  return fetchPaymentSummary(accessToken, { startDate: today, endDate: today });
};

/** Current cashier account orders listing: GET `/registers/current-account/orders`. */
export const fetchCurrentAccountOrders = async (
  accessToken: string,
  params?: { pending?: boolean },
): Promise<Array<Record<string, unknown>>> => {
  const query = params?.pending ? '?pending=true' : '';
  const raw = await getJson(
    accessToken,
    `/registers/current-account/orders${query}`,
  );
  return getListFromPayload(raw);
};

const toNumericValue = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
};

const normalizeTopSellingItem = (
  row: Record<string, unknown>,
  index: number,
): TopSellingItem => ({
  rank: Math.max(1, Math.trunc(toNumericValue(row.rank)) || index + 1),
  menuItemId: String(
    row.menuItemId ?? row.menu_item_id ?? row.itemId ?? row.item_id ?? '',
  ).trim(),
  menuItemName: String(
    row.menuItemName ??
      row.menu_item_name ??
      row.itemName ??
      row.name ??
      'Unknown Item',
  ).trim(),
  totalQuantitySold: Math.max(
    0,
    Math.trunc(
      toNumericValue(
        row.totalQuantitySold ?? row.total_qty_sold ?? row.qty ?? row.quantity,
      ),
    ),
  ),
  totalRevenue: Math.max(
    0,
    toNumericValue(
      row.totalRevenue ?? row.total_revenue ?? row.revenue ?? row.amount,
    ),
  ),
});

/**
 * GET `/orders/top-selling-items?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD&limit=n`
 */
export const fetchTopSellingItems = async (
  accessToken: string,
  params: FetchTopSellingItemsParams,
): Promise<TopSellingItem[]> => {
  const query = new URLSearchParams({
    startDate: params.startDate,
    endDate: params.endDate,
    limit: String(Math.max(1, Math.trunc(params.limit ?? 5))),
  });

  const raw = await getJson(
    accessToken,
    `/orders/top-selling-items?${query.toString()}`,
  );
  const rows = getListFromPayload(raw);
  return rows.map((row, index) => normalizeTopSellingItem(row, index));
};

export type ClearedOrderLine = {
  id: string;
  menuItemName: string;
  variantName: string | null;
  quantity: number;
  unitPrice: number;
  netAmount: number;
  addonSummary: string | null;
};

export type ClearedOrder = {
  id: string;
  orderId: string | null;
  invoiceId: string | null;
  saleType: string;
  tableName: string | null;
  waiterName: string | null;
  customerName: string | null;
  customerMobile: string | null;
  cashierName: string;
  totalAmount: number;
  remarks: string | null;
  clearedAt: string;
  createdAt: string;
  lines: ClearedOrderLine[];
};

const asClearedOrderLine = (
  raw: Record<string, unknown>,
  index: number,
): ClearedOrderLine => {
  const quantity = Number(raw.quantity);
  const unitPrice = Number(raw.unitPrice);
  const netAmount = Number(raw.netAmount);
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : `line-${index}`,
    menuItemName: typeof raw.menuItemName === 'string' ? raw.menuItemName : '',
    variantName:
      typeof raw.variantName === 'string' && raw.variantName.trim()
        ? raw.variantName
        : null,
    quantity: Number.isFinite(quantity) ? quantity : 0,
    unitPrice: Number.isFinite(unitPrice) ? unitPrice : 0,
    netAmount: Number.isFinite(netAmount) ? netAmount : 0,
    addonSummary:
      typeof raw.addonSummary === 'string' && raw.addonSummary.trim()
        ? raw.addonSummary
        : null,
  };
};

const asClearedOrder = (
  raw: Record<string, unknown>,
  index: number,
): ClearedOrder => {
  const rawLines = Array.isArray(raw.lines) ? raw.lines : [];
  const totalAmount = Number(raw.totalAmount);
  return {
    id:
      typeof raw.id === 'string' && raw.id.trim() ? raw.id : `cleared-${index}`,
    orderId:
      typeof raw.orderId === 'string' && raw.orderId.trim()
        ? raw.orderId
        : null,
    invoiceId:
      typeof raw.invoiceId === 'string' && raw.invoiceId.trim()
        ? raw.invoiceId
        : null,
    saleType: typeof raw.saleType === 'string' ? raw.saleType : '',
    tableName:
      typeof raw.tableName === 'string' && raw.tableName.trim()
        ? raw.tableName
        : null,
    waiterName:
      typeof raw.waiterName === 'string' && raw.waiterName.trim()
        ? raw.waiterName
        : null,
    customerName:
      typeof raw.customerName === 'string' && raw.customerName.trim()
        ? raw.customerName
        : null,
    customerMobile:
      typeof raw.customerMobile === 'string' && raw.customerMobile.trim()
        ? raw.customerMobile
        : null,
    cashierName: typeof raw.cashierName === 'string' ? raw.cashierName : '',
    totalAmount: Number.isFinite(totalAmount) ? totalAmount : 0,
    remarks:
      typeof raw.remarks === 'string' && raw.remarks.trim()
        ? raw.remarks
        : null,
    clearedAt:
      typeof raw.clearedAt === 'string'
        ? raw.clearedAt
        : typeof raw.createdAt === 'string'
          ? raw.createdAt
          : '',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    lines: rawLines
      .filter((line): line is Record<string, unknown> =>
        Boolean(line && typeof line === 'object' && !Array.isArray(line)),
      )
      .map((line, lineIndex) => asClearedOrderLine(line, lineIndex)),
  };
};

export const fetchClearedOrders = async (
  accessToken: string,
): Promise<ClearedOrder[]> => {
  const raw = await getJson(accessToken, '/orders/cleared');
  return getListFromPayload(raw).map((row, index) =>
    asClearedOrder(row, index),
  );
};

export const createClearedOrder = async (
  accessToken: string,
  payload: Record<string, unknown>,
): Promise<ClearedOrder | null> => {
  const response = await fetch(`${AUTH_API_BASE_URL}/orders/cleared`, {
    method: 'POST',
    credentials: 'omit',
    headers: authHeaders(accessToken),
    body: JSON.stringify(payload),
  });
  const text = (await response.text()).trim();
  if (!response.ok) {
    redirectIfAuthSessionEnded(response.status, text);
    throw new SaleApiError(
      parseApiErrorMessage(
        text,
        `Request failed (${response.status})`,
        response.status,
      ),
      response.status,
    );
  }
  if (!text) return null;
  try {
    const parsed = unwrapPayload(JSON.parse(text) as unknown);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return asClearedOrder(parsed as Record<string, unknown>, 0);
  } catch {
    return null;
  }
};

/** Prefer `/orders/sales`; falls back to `/orders` if needed. */
export const fetchOrderSalesRows = async (
  accessToken: string,
): Promise<Array<Record<string, unknown>>> => {
  const fallbacks = ['/orders', '/orders?limit=500'];
  let lastError = 'Failed to load sales.';

  try {
    const raw = await getJson(accessToken, '/orders/sales');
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

const extractSingleOrderFromResponse = (
  raw: unknown,
): Record<string, unknown> | null => {
  const unwrapped = unwrapPayload(raw);
  if (!unwrapped || typeof unwrapped !== 'object' || Array.isArray(unwrapped))
    return null;
  const body = unwrapped as Record<string, unknown>;
  const nestedOrder = body.order;
  if (
    nestedOrder &&
    typeof nestedOrder === 'object' &&
    !Array.isArray(nestedOrder)
  ) {
    const nested = nestedOrder as Record<string, unknown>;
    const merged = { ...nested, ...body };
    for (const key of [
      'lines',
      'orderLines',
      'orderLineItems',
      'lineItems',
      'items',
    ]) {
      const nestedLines = nested[key];
      const bodyLines = body[key];
      const nestedCount = Array.isArray(nestedLines) ? nestedLines.length : 0;
      const bodyCount = Array.isArray(bodyLines) ? bodyLines.length : 0;
      if (nestedCount > 0 && bodyCount === 0) {
        merged[key] = nestedLines;
      }
    }
    for (const key of [
      'customer',
      'customerName',
      'customerMobile',
      'customerId',
      'deliveryAddress',
    ]) {
      const nestedValue = nested[key];
      const bodyValue = body[key];
      const nestedPresent =
        nestedValue != null &&
        nestedValue !== '' &&
        !(
          typeof nestedValue === 'object' &&
          Object.keys(nestedValue).length === 0
        );
      const bodyPresent =
        bodyValue != null &&
        bodyValue !== '' &&
        !(typeof bodyValue === 'object' && Object.keys(bodyValue).length === 0);
      if (nestedPresent && !bodyPresent) {
        merged[key] = nestedValue;
      }
    }
    return merged;
  }
  return body;
};

/**
 * Single order / sale detail: GET `/orders/{id}` (supports wrapped `{ data }` or nested `{ order }` bodies).
 * Returns null when the route is missing or the response cannot be parsed as one order object.
 */
export const fetchOrderById = async (
  accessToken: string,
  orderId: string,
): Promise<Record<string, unknown> | null> => {
  try {
    const raw = await getJson(
      accessToken,
      `/orders/${encodeURIComponent(orderId)}`,
    );
    const row = extractSingleOrderFromResponse(raw);
    if (!row || Object.keys(row).length === 0) return null;
    return row;
  } catch {
    return null;
  }
};

export type PublicBillLinkData = {
  invoiceId: string;
  restaurantId: string;
  token: string;
};

/**
 * Signed share data for the public bill page: GET `/orders/{id}/public-bill-link`.
 * Accepts the order id or its invoice id. Returns null if the order can't be found.
 */
export const fetchPublicBillLinkData = async (
  accessToken: string,
  orderIdOrInvoiceId: string,
): Promise<PublicBillLinkData | null> => {
  const id = orderIdOrInvoiceId.trim();
  if (!id || id.startsWith('local-')) return null;
  try {
    const raw = (await getJson(
      accessToken,
      `/orders/${encodeURIComponent(id)}/public-bill-link`,
    )) as Partial<PublicBillLinkData> | null;
    if (!raw?.invoiceId || !raw.restaurantId || !raw.token) return null;
    return {
      invoiceId: raw.invoiceId,
      restaurantId: raw.restaurantId,
      token: raw.token,
    };
  } catch {
    return null;
  }
};

/**
 * Fetch order by invoiceId (e.g., "INV-000046").
 * Loads all orders from GET /orders and finds the one with matching invoiceId.
 * Returns the full order object with its actual database order.id for detail fetches.
 * Returns null when no matching order is found.
 */
export const fetchOrderByInvoiceId = async (
  accessToken: string,
  invoiceId: string,
): Promise<Record<string, unknown> | null> => {
  const normalizedInvoiceId = invoiceId.trim();
  if (!normalizedInvoiceId) return null;

  try {
    const raw = await getJson(accessToken, '/orders?limit=500');
    const rows = getListFromPayload(raw);

    // Search for order matching the invoiceId
    const found = rows.find((row) => {
      const rowInvoiceId = getTrimmedString(row, ['invoiceId', 'invoice_id']);
      const rowId = getTrimmedString(row, ['id']);
      const rowSaleOrderId = getTrimmedString(row, [
        'saleOrderId',
        'sale_order_id',
      ]);

      return (
        rowInvoiceId === normalizedInvoiceId ||
        rowId === normalizedInvoiceId ||
        rowSaleOrderId === normalizedInvoiceId
      );
    });

    if (!found) return null;

    // Fetch the full details using the order's actual database id
    const orderId = getTrimmedString(found, ['id']);
    if (!orderId) return found; // Return the partial object if we can't get the id

    return (await fetchOrderById(accessToken, orderId)) ?? found;
  } catch {
    return null;
  }
};

/**
 * Returns the latest unpaid OPEN draft for a table, or null when none exists.
 * Paid and credit bills stay open but no longer occupy the table.
 */
export const getOpenOrderByTable = async (
  accessToken: string,
  tableId: string,
): Promise<Record<string, unknown> | null> => {
  const normalizedTableId = tableId.trim();
  if (!normalizedTableId) return null;

  const query = encodeURIComponent(normalizedTableId);
  const endpoints = [
    `/orders?tableId=${query}`,
    `/orders?table_id=${query}`,
    '/orders?limit=500',
    '/orders',
  ];

  for (const path of endpoints) {
    try {
      const raw = await getJson(accessToken, path);
      const rows = getListFromPayload(raw);
      const openForTable = rows
        .filter((row) => getTableId(row) === normalizedTableId)
        .filter((row) => Boolean(getOrderId(row)))
        .filter((row) => isOpenOrderRecord(row))
        .filter((row) => isUnpaidTableOccupancy(row))
        .sort((a, b) => getOrderTimestampMs(b) - getOrderTimestampMs(a));

      if (openForTable.length > 0) return openForTable[0];
    } catch {
      // Try next endpoint.
    }
  }

  return null;
};

export const createSaleOrder = async (
  accessToken: string,
  payload: Record<string, unknown>,
): Promise<unknown> => {
  const endpoints = ['/orders'];
  let lastError = 'Failed to create sale.';

  for (const path of endpoints) {
    try {
      const response = await fetch(`${AUTH_API_BASE_URL}${path}`, {
        method: 'POST',
        credentials: 'omit',
        headers: {
          'Content-Type': 'application/json',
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
      if (text) {
        lastError = parseApiErrorMessage(text, lastError, response.status);
      }

      // Only try the next endpoint when this route does not exist.
      // For validation/auth/business errors, stop immediately and show that message.
      if (!isRouteMissing) {
        throw new SaleApiError(
          lastError || `Request failed (${response.status})`,
          response.status,
        );
      }
    } catch (error) {
      if (error instanceof SaleApiError) throw error;
      lastError = error instanceof Error ? error.message : lastError;
      // Network/runtime errors should not be silently retried across endpoints.
      // They usually indicate connectivity/session issues rather than route mismatch.
      throw new SaleApiError(lastError, 0);
    }
  }

  throw new Error(lastError);
};

/** Update an existing order (e.g. finalize payment on the bill created for KOT). */
export const updateSaleOrder = async (
  accessToken: string,
  orderId: string,
  payload: Record<string, unknown>,
): Promise<unknown> => {
  const response = await fetch(
    `${AUTH_API_BASE_URL}/orders/${encodeURIComponent(orderId)}`,
    {
      method: 'PATCH',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    },
  );

  const text = (await response.text()).trim();
  if (!response.ok) {
    throw new SaleApiError(
      parseApiErrorMessage(
        text,
        `Request failed (${response.status})`,
        response.status,
      ),
      response.status,
    );
  }

  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
};

/**
 * PATCH /orders/{orderId}/kot/print
 * @see src/lib/print/print-order-api.ts — typed implementation
 */
export {
  printOrderBill,
  printOrderKOTLines as printOrderKOT,
} from '@/lib/print/print-order-api';

export type {
  PrintBillResponse,
  PrintKotRequest,
  PrintKotResponse,
} from '@/lib/print/contracts';

export const closeOrderBill = async (
  accessToken: string,
  orderId: string,
  force = false,
): Promise<unknown> => {
  void accessToken;
  void orderId;
  void force;
  // Backend PATCH /orders/{id}/close is not used yet — re-enable when available.
  /*
  const forceQuery = force ? "?force=true" : "";
  const response = await fetch(`${AUTH_API_BASE_URL}/orders/${encodeURIComponent(orderId)}/close${forceQuery}`, {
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
  */
  return null;
};

export type OrderCreditSettlementPayload = {
  amount: number;
  method: string;
};

/** PATCH /orders/{id}/credit-settlement — partial or full customer credit settlement. */
export const settleOrderCredit = async (
  accessToken: string,
  orderId: string,
  payload: OrderCreditSettlementPayload,
): Promise<unknown> => {
  const response = await fetch(
    `${AUTH_API_BASE_URL}/orders/${encodeURIComponent(orderId)}/credit-settlement`,
    {
      method: 'PATCH',
      credentials: 'omit',
      headers: authHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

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

export const bulkSettleOrderCredit = async (
  token: string,
  payload: {
    method: string;
    settlements: { orderId: string; amount: number }[];
  },
): Promise<void> => {
  const response = await fetch(
    `${AUTH_API_BASE_URL}/orders/bulk-credit-settlement`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    },
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || 'Failed to bulk settle credit');
  }
};
