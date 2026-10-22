import { AUTH_API_BASE_URL } from '@/lib/auth/constants';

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

const toNumber = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
};

const getString = (
  record: Record<string, unknown>,
  keys: string[],
  fallback = '',
): string => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value))
      return String(value);
  }
  return fallback;
};

const parseReportError = (text: string, status: number): string => {
  let message = text || `Request failed (${status})`;
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const rawMessage = parsed.message ?? parsed.error ?? parsed.detail;
    if (Array.isArray(rawMessage)) {
      const joined = rawMessage.map(String).filter(Boolean).join(', ');
      if (joined) return joined;
    }
    if (typeof rawMessage === 'string' && rawMessage.trim())
      message = rawMessage;
  } catch {
    // use default message
  }
  return message;
};

const normalizeReportId = (value: unknown): string => {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
};

const fetchReportJson = async (
  accessToken: string,
  path: string,
): Promise<unknown> => {
  const response = await fetch(`${AUTH_API_BASE_URL}${path}`, {
    method: 'GET',
    headers: authHeaders(accessToken),
    credentials: 'omit',
    cache: 'no-store',
  });

  const text = (await response.text()).trim();
  if (!response.ok) {
    throw new Error(parseReportError(text, response.status));
  }

  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error('Invalid report response.');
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
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (unwrapPayload(raw) as Record<string, unknown>)
      : {};

  const salesRaw = body.sales;
  const sales = Array.isArray(salesRaw)
    ? (salesRaw as Array<Record<string, unknown>>)
    : [];

  return {
    registerId: getString(body, ['registerId', 'register_id']),
    registerName: getString(
      body,
      ['registerName', 'register_name'],
      'Register',
    ),
    startDate: getString(body, ['startDate', 'start_date']),
    endDate: getString(body, ['endDate', 'end_date']),
    totalOrders: Math.max(
      0,
      Math.trunc(toNumber(body.totalOrders ?? body.total_orders)),
    ),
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
  params: SalesReportParams,
): Promise<SalesReportResponse> => {
  const query = new URLSearchParams({
    registerId: params.registerId.trim(),
    startDate: params.startDate.trim(),
    endDate: params.endDate.trim(),
  });

  const raw = await fetchReportJson(
    accessToken,
    `/reports/sales?${query.toString()}`,
  );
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

const normalizeCustomerSalesReport = (
  raw: unknown,
): CustomerSalesReportResponse => {
  const body =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (unwrapPayload(raw) as Record<string, unknown>)
      : {};

  const ordersRaw = body.orders ?? body.sales;
  const orders = Array.isArray(ordersRaw)
    ? (ordersRaw as Array<Record<string, unknown>>)
    : [];

  return {
    customerId: getString(body, ['customerId', 'customer_id']),
    customerName: getString(
      body,
      ['customerName', 'customer_name'],
      'Customer',
    ),
    customerMobile: getString(body, [
      'customerMobile',
      'customer_mobile',
      'mobile',
    ]),
    startDate: getString(body, ['startDate', 'start_date']),
    endDate: getString(body, ['endDate', 'end_date']),
    totalOrders: Math.max(
      0,
      Math.trunc(toNumber(body.totalOrders ?? body.total_orders)),
    ),
    totalSales: toNumber(body.totalSales ?? body.total_sales),
    totalRefunds: toNumber(body.totalRefunds ?? body.total_refunds),
    netSales: toNumber(body.netSales ?? body.net_sales),
    creditSales: toNumber(body.creditSales ?? body.credit_sales),
    totalCashPayments: toNumber(
      body.totalCashPayments ?? body.total_cash_payments,
    ),
    totalCardPayments: toNumber(
      body.totalCardPayments ?? body.total_card_payments,
    ),
    totalBankPayments: toNumber(
      body.totalBankPayments ?? body.total_bank_payments,
    ),
    orders,
  };
};

/** GET /reports/customer-sales?customerId=&startDate=&endDate= */
export const fetchCustomerSalesReport = async (
  accessToken: string,
  params: CustomerSalesReportParams,
): Promise<CustomerSalesReportResponse> => {
  const query = new URLSearchParams({
    customerId: params.customerId.trim(),
    startDate: params.startDate.trim(),
    endDate: params.endDate.trim(),
  });

  const raw = await fetchReportJson(
    accessToken,
    `/reports/customer-sales?${query.toString()}`,
  );
  return normalizeCustomerSalesReport(raw);
};

export type MenuSalesReportParams = {
  categoryId?: string;
  startDate: string;
  endDate: string;
};

export type MenuSalesLine = {
  orderId: string;
  invoiceId: string;
  invoiceDate: string;
  variantName: string;
  quantity: number;
  unitPrice: number;
  netAmount: number;
};

export type MenuSalesItem = {
  menuItemId: string;
  menuItemName: string;
  categoryId: string;
  categoryName: string;
  quantitySold: number;
  sales: MenuSalesLine[];
};

export type MenuSalesReportResponse = {
  categoryId: string;
  categoryName: string;
  startDate: string;
  endDate: string;
  items: MenuSalesItem[];
};

const normalizeMenuSalesLine = (
  raw: Record<string, unknown>,
): MenuSalesLine => ({
  orderId: getString(raw, ['orderId', 'order_id', 'id']),
  invoiceId: getString(raw, ['invoiceId', 'invoice_id']),
  invoiceDate: getString(raw, ['invoiceDate', 'invoice_date', 'date']),
  variantName: getString(raw, ['variantName', 'variant_name'], '—'),
  quantity: toNumber(raw.quantity),
  unitPrice: toNumber(raw.unitPrice ?? raw.unit_price),
  netAmount: toNumber(raw.netAmount ?? raw.net_amount),
});

const normalizeMenuSalesReport = (raw: unknown): MenuSalesReportResponse => {
  const body =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (unwrapPayload(raw) as Record<string, unknown>)
      : {};

  const itemsRaw = body.items;
  const items: MenuSalesItem[] = Array.isArray(itemsRaw)
    ? itemsRaw
        .map((entry) => {
          const row = entry as Record<string, unknown>;
          const salesRaw = row.sales;
          const sales = Array.isArray(salesRaw)
            ? salesRaw.map((sale) =>
                normalizeMenuSalesLine(sale as Record<string, unknown>),
              )
            : [];
          return {
            menuItemId: getString(row, ['menuItemId', 'menu_item_id']),
            menuItemName: getString(row, ['menuItemName', 'menu_item_name']),
            categoryId: getString(row, ['categoryId', 'category_id']),
            categoryName: getString(row, ['categoryName', 'category_name']),
            quantitySold: toNumber(row.quantitySold ?? row.quantity_sold),
            sales,
          };
        })
        .filter(
          (item) =>
            item.menuItemId.length > 0 &&
            item.menuItemName.length > 0 &&
            item.quantitySold > 0,
        )
    : [];

  return {
    categoryId: getString(body, ['categoryId', 'category_id']),
    categoryName: getString(
      body,
      ['categoryName', 'category_name'],
      'Category',
    ),
    startDate: getString(body, ['startDate', 'start_date']),
    endDate: getString(body, ['endDate', 'end_date']),
    items,
  };
};

/** GET /reports/menu-sales?categoryId=&startDate=&endDate= */
export const fetchMenuSalesReport = async (
  accessToken: string,
  params: MenuSalesReportParams,
): Promise<MenuSalesReportResponse> => {
  const query = new URLSearchParams({
    startDate: params.startDate.trim(),
    endDate: params.endDate.trim(),
  });
  const categoryId = normalizeReportId(params.categoryId);
  if (categoryId) {
    query.set('categoryId', categoryId);
  }

  const raw = await fetchReportJson(
    accessToken,
    `/reports/menu-sales?${query.toString()}`,
  );
  return normalizeMenuSalesReport(raw);
};

export type InventoryUsageReportParams = {
  itemId: string;
  startDate: string;
  endDate: string;
};

export type InventoryUsageDay = {
  date: string;
  itemId: string;
  itemName: string;
  itemSku?: string | null;
  quantityUsed: number;
  unit: string;
};

export type InventoryUsageReportResponse = {
  itemId: string;
  itemName: string;
  itemSku?: string | null;
  unit: string;
  startDate: string;
  endDate: string;
  usage: InventoryUsageDay[];
};

const normalizeInventoryUsageReport = (
  raw: unknown,
): InventoryUsageReportResponse => {
  const body =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (unwrapPayload(raw) as Record<string, unknown>)
      : {};

  const usageRaw = body.usage;
  const usage: InventoryUsageDay[] = Array.isArray(usageRaw)
    ? usageRaw.map((entry) => {
        const row = entry as Record<string, unknown>;
        return {
          date: getString(row, ['date']),
          itemId: getString(row, ['itemId', 'item_id']),
          itemName: getString(row, ['itemName', 'item_name', 'name']),
          quantityUsed: toNumber(row.quantityUsed ?? row.quantity_used),
          unit: getString(row, ['unit'], '—'),
        };
      })
    : [];

  return {
    itemId: getString(body, ['itemId', 'item_id']),
    itemName: getString(body, ['itemName', 'item_name', 'name'], 'Item'),
    itemSku: getString(body, ['itemSku', 'item_sku', 'sku']),
    unit: getString(body, ['unit'], '—'),
    startDate: getString(body, ['startDate', 'start_date']),
    endDate: getString(body, ['endDate', 'end_date']),
    usage,
  };
};

/** GET /reports/inventory-usage?itemId=&startDate=&endDate= */
export const fetchInventoryUsageReport = async (
  accessToken: string,
  params: InventoryUsageReportParams,
): Promise<InventoryUsageReportResponse> => {
  const query = new URLSearchParams({
    itemId: params.itemId.trim(),
    startDate: params.startDate.trim(),
    endDate: params.endDate.trim(),
  });

  const raw = await fetchReportJson(
    accessToken,
    `/reports/inventory-usage?${query.toString()}`,
  );
  return normalizeInventoryUsageReport(raw);
};

export type ProfitAndLossReportParams = {
  startDate: string;
  endDate: string;
};

export type ProfitAndLossPurchaseCreditSummary = {
  id: string;
  supplierName: string;
  amount: number;
  date: string;
  referenceNo?: string;
};

export type ProfitAndLossReportResponse = {
  startDate: string;
  endDate: string;
  totalSales: number;
  creditSettlement: number;
  purchaseCreditSettlement: number;
  totalPurchases: number;
  /** Money suppliers refunded for returned purchases (on the return date). */
  purchaseRefunds: number;
  totalExpenses: number;
  netProfit: number;
  purchaseCreditSummaries: ProfitAndLossPurchaseCreditSummary[];
};

const normalizePurchaseCreditSummaries = (
  raw: unknown,
): ProfitAndLossPurchaseCreditSummary[] => {
  if (!Array.isArray(raw)) return [];

  return raw
    .map((entry) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry))
        return null;
      const row = entry as Record<string, unknown>;
      const id = getString(row, ['id', 'purchaseId', 'purchase_id']);
      const supplierName = getString(row, [
        'supplierName',
        'supplier_name',
        'supplier',
      ]);
      const amount = toNumber(
        row.amount ??
          row.outstanding ??
          row.outstandingAmount ??
          row.outstanding_amount,
      );
      const date = getString(row, [
        'date',
        'receiveDate',
        'receive_date',
        'createdAt',
        'created_at',
      ]);
      const referenceNo = getString(row, [
        'referenceNo',
        'reference_no',
        'refNo',
        'ref_no',
        'reference',
      ]);
      if (!id && !supplierName) return null;
      return {
        id: id || `${supplierName}-${date}`,
        supplierName: supplierName || 'Unknown Supplier',
        amount,
        date,
        ...(referenceNo ? { referenceNo } : {}),
      };
    })
    .filter(
      (entry): entry is ProfitAndLossPurchaseCreditSummary => entry !== null,
    );
};

const normalizeProfitAndLossReport = (
  raw: unknown,
): ProfitAndLossReportResponse => {
  const body =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (unwrapPayload(raw) as Record<string, unknown>)
      : {};

  return {
    startDate: getString(body, ['startDate', 'start_date']),
    endDate: getString(body, ['endDate', 'end_date']),
    totalSales: toNumber(body.totalSales ?? body.total_sales),
    creditSettlement: toNumber(body.creditSettlement ?? body.credit_settlement),
    purchaseCreditSettlement: toNumber(
      body.purchaseCreditSettlement ?? body.purchase_credit_settlement,
    ),
    totalPurchases: toNumber(body.totalPurchases ?? body.total_purchases),
    purchaseRefunds: toNumber(body.purchaseRefunds ?? body.purchase_refunds),
    totalExpenses: toNumber(body.totalExpenses ?? body.total_expenses),
    netProfit: toNumber(body.netProfit ?? body.net_profit),
    purchaseCreditSummaries: normalizePurchaseCreditSummaries(
      body.purchaseCreditSummaries ?? body.purchase_credit_summaries,
    ),
  };
};

/** GET /reports/profit-and-loss?startDate=&endDate= */
export const fetchProfitAndLossReport = async (
  accessToken: string,
  params: ProfitAndLossReportParams,
): Promise<ProfitAndLossReportResponse> => {
  const query = new URLSearchParams({
    startDate: params.startDate.trim(),
    endDate: params.endDate.trim(),
  });

  const raw = await fetchReportJson(
    accessToken,
    `/reports/profit-and-loss?${query.toString()}`,
  );
  return normalizeProfitAndLossReport(raw);
};

export type PurchaseReportParams = {
  startDate: string;
  endDate: string;
  itemId?: string;
};

export type PurchaseReportItem = {
  /** RETURN rows are goods sent back to the supplier (negative qty/total). */
  type: 'PURCHASE' | 'RETURN';
  itemName: string;
  itemSku?: string | null;
  date: string;
  unitPurchased: number;
  purchaseRate: number;
  total: number;
};

export type PurchaseReportResponse = {
  startDate: string;
  endDate: string;
  itemId?: string;
  overallTotalAmount: number;
  /** Cash purchases plus the settled portion of credit purchases. */
  cashPaidAmount: number;
  /** Outstanding balance still to settle on credit purchases. */
  creditSettlementAmount: number;
  items: PurchaseReportItem[];
};

const normalizePurchaseReport = (raw: unknown): PurchaseReportResponse => {
  const body =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (unwrapPayload(raw) as Record<string, unknown>)
      : {};

  const itemsRaw = body.items;
  const items: PurchaseReportItem[] = Array.isArray(itemsRaw)
    ? itemsRaw.map((entry) => {
        const row = entry as Record<string, unknown>;
        return {
          type: row.type === 'RETURN' ? 'RETURN' : 'PURCHASE',
          itemName: getString(row, ['itemName', 'item_name', 'name'], 'Item'),
          date: getString(row, ['date', 'receiveDate', 'receive_date']),
          unitPurchased: toNumber(
            row.unitPurchased ?? row.unit_purchased ?? row.quantity,
          ),
          purchaseRate: toNumber(
            row.purchaseRate ?? row.purchase_rate ?? row.purchasePrice,
          ),
          total: toNumber(row.total),
        };
      })
    : [];

  return {
    startDate: getString(body, ['startDate', 'start_date']),
    endDate: getString(body, ['endDate', 'end_date']),
    itemId: getString(body, ['itemId', 'item_id']),
    overallTotalAmount: toNumber(
      body.overallTotalAmount ?? body.overall_total_amount,
    ),
    cashPaidAmount: toNumber(body.cashPaidAmount ?? body.cash_paid_amount),
    creditSettlementAmount: toNumber(
      body.creditSettlementAmount ?? body.credit_settlement_amount,
    ),
    items,
  };
};

/** GET /reports/purchase?startDate=&endDate=&itemId= */
export const fetchPurchaseReport = async (
  accessToken: string,
  params: PurchaseReportParams,
): Promise<PurchaseReportResponse> => {
  const query = new URLSearchParams({
    startDate: params.startDate.trim(),
    endDate: params.endDate.trim(),
  });
  if (params.itemId?.trim()) {
    query.set('itemId', params.itemId.trim());
  }

  const raw = await fetchReportJson(
    accessToken,
    `/reports/purchase?${query.toString()}`,
  );
  return normalizePurchaseReport(raw);
};

export type ExpenseReportParams = {
  startDate: string;
  endDate: string;
  categoryId?: string;
};

export type ExpenseReportItem = {
  date: string;
  categoryId: string;
  categoryName: string;
  payeeName: string;
  refNo: string;
  description: string;
  paymentMethod: string;
  amount: number;
};

export type ExpenseReportResponse = {
  startDate: string;
  endDate: string;
  categoryId?: string;
  overallTotalAmount: number;
  items: ExpenseReportItem[];
};

const normalizeExpenseReport = (raw: unknown): ExpenseReportResponse => {
  const body =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (unwrapPayload(raw) as Record<string, unknown>)
      : {};

  const itemsRaw = body.items;
  const items: ExpenseReportItem[] = Array.isArray(itemsRaw)
    ? itemsRaw.map((entry) => {
        const row = entry as Record<string, unknown>;
        return {
          date: getString(row, ['date', 'expenseDate', 'expense_date']),
          categoryId: getString(row, ['categoryId', 'category_id']),
          categoryName: getString(
            row,
            ['categoryName', 'category_name'],
            'Uncategorized',
          ),
          payeeName: getString(row, ['payeeName', 'payee_name']),
          refNo: getString(row, ['refNo', 'ref_no']),
          description: getString(row, ['description']),
          paymentMethod: getString(row, ['paymentMethod', 'payment_method']),
          amount: toNumber(row.amount),
        };
      })
    : [];

  return {
    startDate: getString(body, ['startDate', 'start_date']),
    endDate: getString(body, ['endDate', 'end_date']),
    categoryId: getString(body, ['categoryId', 'category_id']) || undefined,
    overallTotalAmount: toNumber(
      body.overallTotalAmount ?? body.overall_total_amount,
    ),
    items,
  };
};

/** GET /reports/expenses?startDate=&endDate=&categoryId= */
export const fetchExpenseReport = async (
  accessToken: string,
  params: ExpenseReportParams,
): Promise<ExpenseReportResponse> => {
  const query = new URLSearchParams({
    startDate: params.startDate.trim(),
    endDate: params.endDate.trim(),
  });
  if (params.categoryId?.trim()) {
    query.set('categoryId', params.categoryId.trim());
  }

  const raw = await fetchReportJson(
    accessToken,
    `/reports/expenses?${query.toString()}`,
  );
  return normalizeExpenseReport(raw);
};

export type ClosedRegistersReportParams = {
  registerId?: string;
  startDate?: string;
  endDate?: string;
};

export type ClosedRegisterSummary = {
  id: string;
  registerId: string;
  registerName: string;
  openedAt: string;
  closedAt: string;
  openedByName: string;
  closedByName: string;
  openingBalance: number;
  totalCashSales: number;
  creditSettlementCash: number;
  cashIn: number;
  totalCashPurchases: number;
  /** Cash suppliers refunded into this session for returned purchases. */
  purchaseRefundCash: number;
  totalCashExpenses: number;
  pettyCash: number;
  cashOut: number;
  closingBalance: number;
};

const normalizeClosedRegisterSummary = (
  raw: unknown,
): ClosedRegisterSummary | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const id = getString(row, ['id']);
  if (!id) return null;

  return {
    id,
    registerId: getString(row, ['registerId', 'register_id']),
    registerName: getString(row, ['registerName', 'register_name'], 'Register'),
    openedAt: getString(row, ['openedAt', 'opened_at']),
    closedAt: getString(row, ['closedAt', 'closed_at']),
    openedByName: getString(row, ['openedByName', 'opened_by_name'], '—'),
    closedByName: getString(row, ['closedByName', 'closed_by_name'], '—'),
    openingBalance: toNumber(row.openingBalance ?? row.opening_balance),
    totalCashSales: toNumber(row.totalCashSales ?? row.total_cash_sales),
    creditSettlementCash: toNumber(
      row.creditSettlementCash ?? row.credit_settlement_cash,
    ),
    cashIn: toNumber(row.cashIn ?? row.cash_in),
    totalCashPurchases: toNumber(
      row.totalCashPurchases ?? row.total_cash_purchases,
    ),
    purchaseRefundCash: toNumber(
      row.purchaseRefundCash ?? row.purchase_refund_cash,
    ),
    totalCashExpenses: toNumber(
      row.totalCashExpenses ?? row.total_cash_expenses,
    ),
    pettyCash: toNumber(row.pettyCash ?? row.petty_cash),
    cashOut: toNumber(row.cashOut ?? row.cash_out),
    closingBalance: toNumber(row.closingBalance ?? row.closing_balance),
  };
};

const normalizeClosedRegistersReport = (
  raw: unknown,
): ClosedRegisterSummary[] => {
  const payload = unwrapPayload(raw);
  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object'
      ? (() => {
          const body = payload as Record<string, unknown>;
          const candidates = [
            body.accounts,
            body.registers,
            body.closedRegisters,
            body.results,
            body.items,
            body.data,
          ];
          for (const candidate of candidates) {
            if (Array.isArray(candidate)) return candidate;
          }
          return [];
        })()
      : [];

  return list
    .map(normalizeClosedRegisterSummary)
    .filter((row): row is ClosedRegisterSummary => row !== null);
};

/** GET /reports/closed-registers?registerId=&startDate=&endDate= */
export const fetchClosedRegistersReport = async (
  accessToken: string,
  params: ClosedRegistersReportParams = {},
): Promise<ClosedRegisterSummary[]> => {
  const query = new URLSearchParams();
  if (params.registerId?.trim()) {
    query.set('registerId', params.registerId.trim());
  }
  if (params.startDate?.trim()) {
    query.set('startDate', params.startDate.trim());
  }
  if (params.endDate?.trim()) {
    query.set('endDate', params.endDate.trim());
  }

  const qs = query.toString();
  const raw = await fetchReportJson(
    accessToken,
    `/reports/closed-registers${qs ? `?${qs}` : ''}`,
  );
  return normalizeClosedRegistersReport(raw);
};
