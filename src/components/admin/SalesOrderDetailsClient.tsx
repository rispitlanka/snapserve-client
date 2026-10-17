'use client';

import {
  AdminTableFrame,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from '@/components/admin/AdminTable';
import AppLoader from '@/components/common/AppLoader';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import {
  AUTH_API_BASE_URL,
  ROLE_DASHBOARD_ROUTE,
  getAuthSession,
} from '@/lib/auth';
import { listCustomers } from '@/lib/customers';
import {
  formatDateTimeForDisplay,
  formatMoney,
  formatPaymentMethodCode,
} from '@/lib/format';
import { closeOrderBill, fetchOrderByInvoiceId } from '@/lib/sales/api';
import {
  formatOrderStatusLabel,
  formatPaymentMethodLabel,
  formatPaymentStatusLabel,
  getSalePaymentStatusUpper,
  isCreditSaleOrder,
} from '@/lib/sales/format';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type SalesOrderDetailsClientProps = {
  invoiceId: string;
};

type RefundDraftItem = {
  orderLineId: string;
  name: string;
  unitPrice: number;
  maxQty: number;
  returnQty: number;
};

type InvoiceAddon = {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
};

type OrderLedgerEntry = {
  id?: string;
  method?: string;
  amount?: number;
  createdAt?: string;
};

const SALES_BREADCRUMB_EVENT = 'app:sales-breadcrumb-label-updated';

const getField = (
  record: Record<string, unknown>,
  keys: string[],
  fallback = '—',
): string => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value))
      return String(value);
  }
  return fallback;
};

const hasText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const toNumber = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
};

const resolveItems = (
  order: Record<string, unknown>,
): Array<Record<string, unknown>> => {
  const nestedOrder = order.order;
  if (
    nestedOrder &&
    typeof nestedOrder === 'object' &&
    !Array.isArray(nestedOrder)
  ) {
    const fromNested = resolveItems(nestedOrder as Record<string, unknown>);
    if (fromNested.length > 0) return fromNested;
  }

  const directCandidates = [
    order.items,
    order.orderItems,
    order.order_items,
    order.invoiceItems,
    order.invoice_items,
    order.lines,
    order.lineItems,
    order.line_items,
  ];
  for (const candidate of directCandidates) {
    if (Array.isArray(candidate))
      return candidate as Array<Record<string, unknown>>;
  }
  if (
    order.details &&
    typeof order.details === 'object' &&
    !Array.isArray(order.details)
  ) {
    const nested = order.details as Record<string, unknown>;
    return resolveItems(nested);
  }
  return [];
};

const resolveItemAddons = (row: Record<string, unknown>): InvoiceAddon[] => {
  const raw =
    row.addons ??
    row.addOns ??
    row.itemAddons ??
    row.orderAddons ??
    row.order_addons;
  if (!Array.isArray(raw)) return [];

  return raw
    .filter(
      (entry): entry is Record<string, unknown> =>
        typeof entry === 'object' && entry !== null && !Array.isArray(entry),
    )
    .map((entry, index) => {
      const addonObj =
        entry.addon &&
        typeof entry.addon === 'object' &&
        !Array.isArray(entry.addon)
          ? (entry.addon as Record<string, unknown>)
          : null;
      const id =
        getField(entry, ['addonId', 'addonsId', 'addon_id', 'id'], '') ||
        getField(addonObj ?? {}, ['id', 'addonId', 'addon_id'], '') ||
        `addon-${index + 1}`;
      const name =
        getField(entry, ['name', 'addonName', 'title'], '') ||
        getField(addonObj ?? {}, ['name', 'addonName', 'title'], '') ||
        id;
      const quantity = Math.max(
        1,
        toNumber(entry.quantity ?? entry.qty ?? entry.count ?? 1) || 1,
      );
      const unitPrice = toNumber(
        entry.price ??
          entry.unitPrice ??
          entry.unit_price ??
          entry.addonsPrice ??
          entry.addonPrice,
      );
      const totalPrice = toNumber(
        entry.totalPrice ?? entry.total_price ?? unitPrice * quantity,
      );
      return { id, name, quantity, unitPrice, totalPrice };
    });
};

const resolveObject = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
};

const resolveLedgerEntries = (value: unknown): OrderLedgerEntry[] => {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return [];
    const row = entry as Record<string, unknown>;
    return [
      {
        id: typeof row.id === 'string' ? row.id : undefined,
        method: typeof row.method === 'string' ? row.method : undefined,
        amount: toNumber(row.amount),
        createdAt:
          typeof row.createdAt === 'string' ? row.createdAt : undefined,
      },
    ];
  });
};

const normalizeOrderShape = (
  row: Record<string, unknown>,
): Record<string, unknown> => {
  const nestedOrder = resolveObject(row.order);
  if (!nestedOrder) return row;
  // Keep top-level values but pull nested order fields up for a stable render shape.
  return { ...nestedOrder, ...row };
};

const resolvePersonName = (
  order: Record<string, unknown> | null,
  key: 'placedBy' | 'receivedBy',
): string => {
  if (!order) return '—';
  const nested = resolveObject(order.order);
  const source = nested ?? order;
  const obj = resolveObject(source[key]);
  if (!obj) return '—';
  return getField(obj, ['name'], '—');
};

const resolveCustomer = (order: Record<string, unknown> | null): string => {
  if (!order) return '—';
  const nested = resolveObject(order.order);
  const direct = getField(
    order,
    ['customerName', 'customer_name', 'customerFullName', 'customer_full_name'],
    '',
  );
  if (direct) return direct;
  const nestedDirect = getField(
    nested ?? {},
    ['customerName', 'customer_name', 'customerFullName', 'customer_full_name'],
    '',
  );
  if (nestedDirect) return nestedDirect;

  const customerObj = resolveObject(
    nested?.customer ??
      order.customer ??
      nested?.customerDetails ??
      order.customerDetails ??
      nested?.customerInfo ??
      order.customerInfo ??
      nested?.selectedCustomer ??
      order.selectedCustomer,
  );
  if (customerObj) {
    const customerName = getField(
      customerObj,
      ['name', 'customerName', 'fullName', 'displayName'],
      '',
    );
    if (customerName) return customerName;
  }
  return '—';
};

const resolveCustomerMobile = (
  order: Record<string, unknown> | null,
): string => {
  if (!order) return '—';
  const direct = getField(
    order,
    [
      'customerMobile',
      'mobileNumber',
      'customerPhone',
      'customerPhoneNumber',
      'phone',
      'contactNumber',
      'customerMobileNumber',
      'mobile',
      'customer_mobile',
      'mobile_number',
    ],
    '',
  );
  if (direct) return direct;

  const nested = resolveObject(order.order);
  const nestedDirect = getField(
    nested ?? {},
    [
      'customerMobile',
      'mobileNumber',
      'customerPhone',
      'customerPhoneNumber',
      'phone',
      'contactNumber',
      'customerMobileNumber',
      'mobile',
      'customer_mobile',
      'mobile_number',
    ],
    '',
  );
  if (nestedDirect) return nestedDirect;

  const customerObj = resolveObject(
    nested?.customer ??
      order.customer ??
      nested?.customerDetails ??
      order.customerDetails ??
      nested?.customerInfo ??
      order.customerInfo ??
      nested?.selectedCustomer ??
      order.selectedCustomer,
  );
  if (customerObj) {
    const customerMobile = getField(
      customerObj,
      [
        'mobileNumber',
        'phone',
        'contactNumber',
        'mobile',
        'customerPhone',
        'customerPhoneNumber',
      ],
      '',
    );
    if (customerMobile) return customerMobile;
  }
  return '—';
};

const resolveCustomerId = (order: Record<string, unknown> | null): string => {
  if (!order) return '';
  const nested = resolveObject(order.order);
  return (
    getField(
      order,
      [
        'customerId',
        'customer_id',
        'customerRef',
        'customer_ref',
        'customerCode',
        'customer_code',
      ],
      '',
    ) ||
    getField(
      nested ?? {},
      ['customerId', 'customer_id', 'customerRef', 'customer_ref'],
      '',
    )
  );
};

const isRefundedOrder = (order: Record<string, unknown> | null): boolean => {
  if (!order) return false;
  const nested = resolveObject(order.order);
  const source = nested ?? order;
  const status = getField(
    source,
    ['status', 'paymentStatus', 'payment_status'],
    '',
  ).toUpperCase();
  if (status.includes('REFUND')) return true;
  if (toNumber(source.returnedAmount ?? source.return_amount) > 0) return true;
  const lines = resolveItems(source);
  return lines.some(
    (line) =>
      toNumber(
        line.returnedAmount ??
          line.returned_amount ??
          line.returnQty ??
          line.return_qty,
      ) > 0,
  );
};

const isVoidedOrder = (order: Record<string, unknown> | null): boolean => {
  if (!order) return false;
  const nested = resolveObject(order.order);
  const source = nested ?? order;
  const status = getField(
    source,
    ['status', 'paymentStatus', 'payment_status'],
    '',
  ).toUpperCase();
  if (status.includes('VOID') || status.includes('CANCEL')) return true;
  return false;
};

const isWasteOrder = (order: Record<string, unknown> | null): boolean => {
  if (!order) return false;
  const nested = resolveObject(order.order);
  const source = nested ?? order;
  const status = getField(
    source,
    ['status', 'orderStatus', 'order_status'],
    '',
  ).toUpperCase();
  if (status.includes('WASTE')) return true;
  return false;
};

const resolveInvoiceLabel = (order: Record<string, unknown> | null): string => {
  if (!order) return '';
  const nested = resolveObject(order.order);
  return (
    getField(
      order,
      [
        'invoiceNo',
        'invoice_no',
        'refNo',
        'ref_no',
        'invoiceId',
        'invoice_id',
        'saleOrderId',
        'sale_order_id',
        'id',
      ],
      '',
    ) ||
    getField(
      nested ?? {},
      [
        'invoiceNo',
        'invoice_no',
        'refNo',
        'ref_no',
        'invoiceId',
        'invoice_id',
        'saleOrderId',
        'sale_order_id',
        'id',
      ],
      '',
    )
  );
};

export default function SalesOrderDetailsClient({
  invoiceId,
}: SalesOrderDetailsClientProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [orderRow, setOrderRow] = useState<Record<string, unknown> | null>(
    null,
  );
  const [isVoiding, setIsVoiding] = useState(false);
  const [isWasting, setIsWasting] = useState(false);
  const [isRefunding, setIsRefunding] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [isVoidModalOpen, setIsVoidModalOpen] = useState(false);
  const [isWasteModalOpen, setIsWasteModalOpen] = useState(false);
  const [isRefundModalOpen, setIsRefundModalOpen] = useState(false);
  const [wasteReasonInput, setWasteReasonInput] = useState(
    'End of day leftovers',
  );
  const [refundItems, setRefundItems] = useState<RefundDraftItem[]>([]);
  const [refundMethodsState, setRefundMethodsState] = useState<
    { method: string; amount: number }[]
  >([{ method: 'CASH', amount: 0 }]);

  const loadOrder = useCallback(async () => {
    const session = getAuthSession();
    if (!session) {
      router.replace('/signin');
      return;
    }
    if (session.user.role !== 'admin' && session.user.role !== 'cashier') {
      router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
      return;
    }

    const decodedId = decodeURIComponent(invoiceId);
    setIsLoading(true);
    setError('');
    try {
      const enrichWithCustomerFallback = async (
        row: Record<string, unknown>,
      ) => {
        const normalizedRow = normalizeOrderShape(row);
        const hasCustomerName = resolveCustomer(normalizedRow) !== '—';
        const hasCustomerMobile = resolveCustomerMobile(normalizedRow) !== '—';
        if (hasCustomerName && hasCustomerMobile) return normalizedRow;

        const customerId = resolveCustomerId(normalizedRow);
        if (!customerId) return normalizedRow;

        try {
          const customers = await listCustomers(session.accessToken);
          const matched =
            customers.find((customer) => customer.id === customerId) ??
            customers.find((customer) => {
              const customerRow = customer as Record<string, unknown>;
              return (
                getField(
                  customerRow,
                  ['customerId', 'customer_id', 'id'],
                  '',
                ) === customerId
              );
            });
          if (!matched) return normalizedRow;
          const customerRow = matched as Record<string, unknown>;
          const fallbackCustomerName = getField(
            customerRow,
            [
              'name',
              'customerName',
              'customer_name',
              'fullName',
              'displayName',
            ],
            '',
          );
          const fallbackCustomerMobile = getField(
            customerRow,
            [
              'mobileNumber',
              'phone',
              'contactNumber',
              'mobile',
              'customerPhone',
            ],
            '',
          );
          const currentCustomerName = getField(
            normalizedRow,
            [
              'customerName',
              'customer_name',
              'customerFullName',
              'customer_full_name',
            ],
            '',
          );
          const currentCustomerMobile = getField(
            normalizedRow,
            [
              'customerMobile',
              'mobileNumber',
              'customerPhone',
              'customerPhoneNumber',
              'phone',
              'contactNumber',
              'customerMobileNumber',
              'mobile',
            ],
            '',
          );
          return {
            ...normalizedRow,
            customerName: hasText(currentCustomerName)
              ? currentCustomerName
              : fallbackCustomerName,
            customerMobile: hasText(currentCustomerMobile)
              ? currentCustomerMobile
              : fallbackCustomerMobile,
            customer: resolveObject(normalizedRow.customer) ?? customerRow,
          };
        } catch {
          return normalizedRow;
        }
      };

      // Load the order using invoiceId, which internally finds it by matching invoiceId and fetches full details
      const order = await fetchOrderByInvoiceId(session.accessToken, decodedId);
      if (!order) {
        setError('Sales order not found.');
        setOrderRow(null);
        return;
      }

      setOrderRow(await enrichWithCustomerFallback(order));
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Failed to load sales order details.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [invoiceId, router]);

  useEffect(() => {
    // Defer loading to avoid calling setState synchronously inside effect body.
    Promise.resolve().then(() => void loadOrder());
  }, [loadOrder]);

  const getOrderId = useCallback(
    () => getField(orderRow ?? {}, ['id', 'saleOrderId'], ''),
    [orderRow],
  );

  const callOrderPatch = useCallback(
    async (path: string, body?: Record<string, unknown>) => {
      const session = getAuthSession();
      if (!session) {
        router.replace('/signin');
        throw new Error('Session expired. Please sign in again.');
      }

      const response = await fetch(`${AUTH_API_BASE_URL}${path}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.accessToken}`,
        },
        credentials: 'omit',
        body: body ? JSON.stringify(body) : undefined,
      });

      const text = (await response.text()).trim();
      if (!response.ok) {
        throw new Error(text || `Request failed (${response.status})`);
      }
    },
    [router],
  );

  const handleVoid = useCallback(async () => {
    const orderId = getOrderId();
    if (!orderId) {
      toast.error('Order ID is missing.');
      return;
    }
    if (isVoidedOrder(orderRow)) {
      toast.error('Order is already voided.');
      return;
    }
    if (isRefundedOrder(orderRow)) {
      toast.error('Refunded bills cannot be voided.');
      return;
    }
    if (isWasteOrder(orderRow)) {
      toast.error('Waste bills cannot be voided.');
      return;
    }

    try {
      setIsVoiding(true);
      await callOrderPatch(`/orders/${encodeURIComponent(orderId)}/void`);
      toast.success('Order voided successfully.');
      setIsVoidModalOpen(false);
      await loadOrder();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to void order.');
    } finally {
      setIsVoiding(false);
    }
  }, [callOrderPatch, getOrderId, loadOrder, orderRow]);

  const isPaidBill = useMemo(() => {
    if (!orderRow) return false;

    const paymentStatus = getSalePaymentStatusUpper(orderRow);
    if (
      paymentStatus.includes('PAID') ||
      paymentStatus.includes('SETTLED') ||
      paymentStatus.includes('COMPLETE') ||
      paymentStatus.includes('SUCCESS')
    ) {
      return true;
    }

    return formatPaymentStatusLabel(orderRow) === 'Payment Complete';
  }, [orderRow]);

  const handleWaste = useCallback(async () => {
    const orderId = getOrderId();
    if (!orderId) {
      toast.error('Order ID is missing.');
      return;
    }
    if (isVoidedOrder(orderRow)) {
      toast.error('Voided bills cannot be marked as waste.');
      return;
    }
    if (isRefundedOrder(orderRow)) {
      toast.error('Refunded bills cannot be marked as waste.');
      return;
    }
    if (isPaidBill) {
      toast.error(
        'Paid orders cannot be marked as waste. Void/refund it first.',
      );
      return;
    }
    if (!wasteReasonInput.trim()) {
      toast.error('Waste reason is required.');
      return;
    }

    try {
      setIsWasting(true);
      await callOrderPatch(`/orders/${encodeURIComponent(orderId)}/waste`, {
        reason: wasteReasonInput.trim(),
      });
      toast.success('Order marked as waste.');
      setIsWasteModalOpen(false);
      await loadOrder();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to mark waste.');
    } finally {
      setIsWasting(false);
    }
  }, [
    callOrderPatch,
    getOrderId,
    isPaidBill,
    loadOrder,
    wasteReasonInput,
    orderRow,
  ]);

  const itemRows = useMemo(
    () => (orderRow ? resolveItems(orderRow) : []),
    [orderRow],
  );

  const buildRefundDraftItems = useCallback((): RefundDraftItem[] => {
    return itemRows
      .map((row, index) => {
        const orderLineId = getField(
          row,
          ['orderLineId', 'lineId', 'id', 'itemId'],
          `line-${index + 1}`,
        );
        const name = getField(
          row,
          ['menuItemName', 'itemName', 'name', 'productName', 'title'],
          `Item ${index + 1}`,
        );
        const qty = toNumber(row.qty ?? row.quantity ?? 0);
        const returnedQty = toNumber(
          row.returnedQty ?? row.returnQty ?? row.return_quantity ?? 0,
        );
        const maxQty = Math.max(0, qty - returnedQty);
        const unitPrice = toNumber(
          row.price ?? row.unitPrice ?? row.unit_price ?? row.sellingPrice,
        );
        return { orderLineId, name, unitPrice, maxQty, returnQty: 0 };
      })
      .filter((item) => item.maxQty > 0);
  }, [itemRows]);

  const openRefundModal = useCallback(() => {
    if (!orderRow) return;
    if (isCreditSaleOrder(orderRow)) {
      toast.error('Credit sales cannot be refunded.');
      return;
    }
    if (isVoidedOrder(orderRow)) {
      toast.error('Voided bills cannot be refunded.');
      return;
    }
    if (isWasteOrder(orderRow)) {
      toast.error('Waste bills cannot be refunded.');
      return;
    }
    setRefundItems(buildRefundDraftItems());
    setIsRefundModalOpen(true);
  }, [buildRefundDraftItems, orderRow]);

  const updateRefundQty = useCallback(
    (orderLineId: string, nextQty: number) => {
      setRefundItems((prev) => {
        const nextItems = prev.map((item) =>
          item.orderLineId === orderLineId
            ? {
                ...item,
                returnQty: Math.min(
                  item.maxQty,
                  Math.max(
                    0,
                    Number.isFinite(nextQty) ? Math.floor(nextQty) : 0,
                  ),
                ),
              }
            : item,
        );

        // Auto-sync refund method amount if only one method is present
        setRefundMethodsState((prevMethods) => {
          if (prevMethods.length === 1) {
            const newTotal = nextItems.reduce(
              (acc, item) => acc + item.returnQty * item.unitPrice,
              0,
            );
            return [{ ...prevMethods[0], amount: newTotal }];
          }
          return prevMethods;
        });

        return nextItems;
      });
    },
    [],
  );

  const handleRefund = useCallback(async () => {
    const orderId = getOrderId();
    if (!orderId) {
      toast.error('Order ID is missing.');
      return;
    }
    if (isVoidedOrder(orderRow)) {
      toast.error('Voided bills cannot be refunded.');
      return;
    }
    if (isWasteOrder(orderRow)) {
      toast.error('Waste bills cannot be refunded.');
      return;
    }
    if (isCreditSaleOrder(orderRow)) {
      toast.error('Credit sales cannot be refunded.');
      return;
    }

    const selectedItems = refundItems.filter((item) => item.returnQty > 0);
    if (selectedItems.length === 0) {
      toast.error('Select at least one item quantity to refund.');
      return;
    }

    try {
      const computedTotal = selectedItems.reduce(
        (acc, item) => acc + item.returnQty * item.unitPrice,
        0,
      );
      const providedTotal = refundMethodsState.reduce(
        (sum, rm) => sum + Number(rm.amount || 0),
        0,
      );
      if (Math.abs(providedTotal - computedTotal) > 0.01) {
        toast.error(
          `Refund methods total (LKR ${formatMoney(providedTotal)}) must equal returned items total (LKR ${formatMoney(computedTotal)}).`,
        );
        return;
      }

      setIsRefunding(true);
      await callOrderPatch(`/orders/${encodeURIComponent(orderId)}/refund`, {
        items: selectedItems.map((item) => {
          const amount = item.returnQty * item.unitPrice;
          return {
            orderLineId: item.orderLineId,
            returnQty: item.returnQty,
            returnAmount: amount,
            refundAmount: amount,
          };
        }),
        refunds: refundMethodsState
          .map((rm) => ({
            method: rm.method,
            amount: Number(rm.amount || 0),
          }))
          .filter((rm) => rm.amount > 0),
      });
      toast.success('Refund processed successfully.');
      setIsRefundModalOpen(false);
      await loadOrder();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to process refund.',
      );
    } finally {
      setIsRefunding(false);
    }
  }, [
    callOrderPatch,
    getOrderId,
    loadOrder,
    refundItems,
    orderRow,
    refundMethodsState,
  ]);

  const handleCloseBill = useCallback(async () => {
    const orderId = getOrderId();
    if (!orderId) {
      toast.error('Order ID is missing.');
      return;
    }
    if (isVoidedOrder(orderRow)) {
      toast.error('Voided bills cannot be closed.');
      return;
    }
    if (isWasteOrder(orderRow)) {
      toast.error('Waste bills cannot be closed.');
      return;
    }
    if (isRefundedOrder(orderRow)) {
      toast.error('Refunded bills cannot be closed.');
      return;
    }
    const session = getAuthSession();
    if (!session?.accessToken) {
      router.replace('/signin');
      toast.error('Session expired. Please sign in again.');
      return;
    }
    if (session.user.role !== 'admin') {
      toast.error('Only restaurant admins can close bills.');
      return;
    }

    try {
      setIsClosing(true);
      await closeOrderBill(session.accessToken, orderId, false);
      toast.success('Bill closed successfully.');
      await loadOrder();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to close bill.');
    } finally {
      setIsClosing(false);
    }
  }, [getOrderId, loadOrder, router, orderRow]);

  const computedItemsNetTotal = useMemo(
    () =>
      itemRows.reduce(
        (sum, row) =>
          sum +
          toNumber(
            row.netAmount ??
              row.netTotal ??
              row.total ??
              row.amount ??
              toNumber(row.qty ?? row.quantity) *
                toNumber(row.price ?? row.unitPrice ?? row.unit_price),
          ),
        0,
      ),
    [itemRows],
  );

  const billingSummary = useMemo(() => {
    const billTotal = toNumber(
      orderRow?.billTotal ?? orderRow?.totalAmount ?? computedItemsNetTotal,
    );

    // Calculate the bill discount dynamically if percentage/fixed properties are present
    let billDiscount = 0;
    if (
      orderRow?.billDiscountType === 'PERCENTAGE' &&
      orderRow?.billDiscountValue
    ) {
      billDiscount = billTotal * (toNumber(orderRow.billDiscountValue) / 100);
    } else if (
      orderRow?.billDiscountType === 'AMOUNT' &&
      orderRow?.billDiscountValue
    ) {
      billDiscount = toNumber(orderRow.billDiscountValue);
    } else if (orderRow?.billDiscountValue) {
      billDiscount = toNumber(orderRow.billDiscountValue);
    } else {
      billDiscount = toNumber(
        orderRow?.discount ?? orderRow?.billDiscount ?? orderRow?.bill_discount,
      );
    }

    const vatAmount = toNumber(orderRow?.vatAmount ?? orderRow?.vat);

    const serviceCharge = toNumber(
      orderRow?.serviceChargeAmount ??
        orderRow?.serviceCharge ??
        orderRow?.service_charge ??
        (orderRow?.serviceChargePercent !== undefined
          ? (toNumber(orderRow.serviceChargePercent) / 100) * billTotal
          : 0),
    );

    const extraChargesList = Array.isArray(orderRow?.extraCharges)
      ? orderRow.extraCharges
      : [];
    const extraChargesSum = extraChargesList.reduce(
      (sum: number, ec: { amount?: unknown; value?: unknown }) =>
        sum + toNumber(ec?.amount ?? ec?.value),
      0,
    );
    const extraCharges =
      toNumber(
        orderRow?.extraCharge ??
          orderRow?.extraChargesAmount ??
          orderRow?.extra_charges,
      ) || extraChargesSum;

    const totalAmount = toNumber(
      orderRow?.totalAmount ??
        orderRow?.netAmount ??
        billTotal - billDiscount + vatAmount + serviceCharge + extraCharges,
    );

    return {
      billTotal,
      billDiscount,
      vatAmount,
      serviceCharge,
      extraCharges,
      totalAmount,
    };
  }, [computedItemsNetTotal, orderRow]);
  const isRefundedBill = useMemo(() => isRefundedOrder(orderRow), [orderRow]);
  const isVoidedBill = useMemo(() => isVoidedOrder(orderRow), [orderRow]);
  const isClearedBill = useMemo(
    () => formatOrderStatusLabel(orderRow ?? {}) === 'Cleared',
    [orderRow],
  );
  const isWasteBill = useMemo(() => isWasteOrder(orderRow), [orderRow]);
  const isCreditSaleBill = useMemo(
    () => isCreditSaleOrder(orderRow),
    [orderRow],
  );
  const canShowCloseBillButton = getAuthSession()?.user.role !== 'cashier';
  const returnedAmount = useMemo(() => {
    if (!isRefundedBill || !orderRow) return 0;

    const topLevelReturnedAmount = toNumber(
      orderRow.returnedAmount ?? orderRow.returned_amount,
    );
    if (topLevelReturnedAmount > 0) return topLevelReturnedAmount;

    return resolveItems(orderRow).reduce(
      (sum, line) =>
        sum +
        toNumber(
          line.returnedAmount ??
            line.returned_amount ??
            line.returnQty ??
            line.return_qty,
        ),
      0,
    );
  }, [isRefundedBill, orderRow]);
  useEffect(() => {
    if (typeof window === 'undefined' || !orderRow) return;
    const routeSegment = decodeURIComponent(invoiceId).trim();
    if (!routeSegment) return;
    const invoiceLabel = resolveInvoiceLabel(orderRow).trim();
    if (!invoiceLabel) return;
    try {
      window.sessionStorage.setItem(
        `sales-breadcrumb:${routeSegment}`,
        invoiceLabel,
      );
      window.dispatchEvent(new Event(SALES_BREADCRUMB_EVENT));
    } catch {
      // ignore breadcrumb cache write failures
    }
  }, [invoiceId, orderRow]);

  if (isLoading) return <AppLoader message="Loading sales order details..." />;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
              Invoice Details
            </h1>
            {isRefundedBill ? (
              <span className="inline-flex items-center rounded-full border border-error-200 bg-error-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300">
                Refunded
              </span>
            ) : null}
            {isClearedBill ? (
              <span className="inline-flex items-center rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-gray-700 dark:border-gray-700 dark:bg-white/5 dark:text-gray-300">
                Cleared
              </span>
            ) : null}
            {isVoidedBill ? (
              <span className="inline-flex items-center rounded-full border border-error-200 bg-error-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300">
                VOIDED
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Invoice:{' '}
            {orderRow
              ? resolveInvoiceLabel(orderRow) || decodeURIComponent(invoiceId)
              : decodeURIComponent(invoiceId)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={
              !orderRow ||
              isVoiding ||
              isWasting ||
              isRefunding ||
              isClosing ||
              isRefundedBill ||
              isVoidedBill ||
              isClearedBill ||
              isWasteBill
            }
            onClick={() => {
              if (isRefundedBill) {
                toast.error('Refunded bills cannot be voided.');
                return;
              }
              if (isVoidedBill) {
                toast.error('Order is already voided.');
                return;
              }
              if (isWasteBill) {
                toast.error('Waste bills cannot be voided.');
                return;
              }
              setIsVoidModalOpen(true);
            }}
          >
            {isVoiding ? 'Voiding...' : 'Void'}
          </Button>
          {/*
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!orderRow || isVoiding || isWasting || isRefunding || isClosing || isVoidedBill || isClearedBill || isRefundedBill || isWasteBill || isPaidBill}
            onClick={() => {
              if (isVoidedBill) {
                toast.error("Voided bills cannot be marked as waste.");
                return;
              }
              if (isRefundedBill) {
                toast.error("Refunded bills cannot be marked as waste.");
                return;
              }
              if (isPaidBill) {
                toast.error("Paid orders cannot be marked as waste. Void/refund it first.");
                return;
              }
              if (isWasteBill) {
                toast.error("Order is already marked as waste.");
                return;
              }
              setIsWasteModalOpen(true);
            }}
          >
            {isWasting ? "Saving..." : "Waste"}
          </Button>
          */}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={
              !orderRow ||
              isVoiding ||
              isWasting ||
              isRefunding ||
              isClosing ||
              isVoidedBill ||
              isClearedBill ||
              isWasteBill ||
              isRefundedBill ||
              isCreditSaleBill
            }
            onClick={() => {
              if (isVoidedBill) {
                toast.error('Voided bills cannot be refunded.');
                return;
              }
              if (isWasteBill) {
                toast.error('Waste bills cannot be refunded.');
                return;
              }
              if (isRefundedBill) {
                toast.error('Order already refunded.');
                return;
              }
              if (isCreditSaleBill) {
                toast.error('Credit sales cannot be refunded.');
                return;
              }
              openRefundModal();
            }}
          >
            {isRefunding ? 'Refunding...' : 'Refund'}
          </Button>
          {canShowCloseBillButton ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={
                !orderRow ||
                isVoiding ||
                isWasting ||
                isRefunding ||
                isClosing ||
                isVoidedBill ||
                isClearedBill ||
                isWasteBill ||
                isRefundedBill
              }
              onClick={() => {
                if (isVoidedBill) {
                  toast.error('Voided bills cannot be closed.');
                  return;
                }
                if (isWasteBill) {
                  toast.error('Waste bills cannot be closed.');
                  return;
                }
                if (isRefundedBill) {
                  toast.error('Refunded bills cannot be closed.');
                  return;
                }
                handleCloseBill();
              }}
            >
              {isClosing ? 'Closing...' : 'Close Bill'}
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => router.push('/manage-sales')}
          >
            Back to Orders
          </Button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          {error}
        </div>
      ) : null}

      <section className="rounded-xl border border-border-default bg-surface-base p-4 max-[699px]:p-3">
        <h2 className="text-base font-semibold text-content-primary max-[699px]:text-sm">
          Invoice Header
        </h2>

        {/* Mobile: simple list */}
        <div className="mt-3 divide-y divide-border-default overflow-hidden rounded-xl border border-border-default min-[700px]:hidden">
          {(
            [
              {
                label: 'Created On',
                value: formatDateTimeForDisplay(
                  getField(
                    orderRow ?? {},
                    ['createdAt', 'invoiceDate', 'date'],
                    '',
                  ),
                ),
              },
              {
                label: 'Order Status',
                value: orderRow ? formatOrderStatusLabel(orderRow) : '—',
              },
              {
                label: 'Payment Status',
                value: orderRow ? formatPaymentStatusLabel(orderRow) : '—',
              },
              ...(isRefundedBill
                ? [
                    {
                      label: 'Returned Amount',
                      value: `LKR ${formatMoney(returnedAmount)}`,
                    },
                  ]
                : []),
              {
                label: 'Order Placed By',
                value: resolvePersonName(orderRow, 'placedBy'),
              },
              {
                label: 'Payment Received By',
                value: resolvePersonName(orderRow, 'receivedBy'),
              },
              {
                label: 'Payment Method',
                value: formatPaymentMethodLabel(orderRow),
              },
              {
                label: 'Customer',
                value: resolveCustomer(orderRow),
              },
              {
                label: 'Customer Mobile',
                value: resolveCustomerMobile(orderRow),
              },
              {
                label: 'Remarks',
                value: getField(orderRow ?? {}, ['remarks', 'notes', 'remark']),
              },
            ] as Array<{ label: string; value: string }>
          ).map((row) => (
            <div
              key={row.label}
              className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-sm"
            >
              <span className="shrink-0 text-content-tertiary">
                {row.label}
              </span>
              <span className="text-right font-medium whitespace-pre-wrap text-content-primary">
                {row.value}
              </span>
            </div>
          ))}
        </div>

        {/* Desktop/tablet: card grid */}
        <div className="mt-3 hidden grid-cols-1 gap-3 min-[700px]:grid md:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-8">
          <div className="rounded-lg border border-border-default px-3 py-2">
            <p className="text-xs text-content-tertiary">Created On</p>
            <p className="text-sm font-medium text-content-primary">
              {formatDateTimeForDisplay(
                getField(
                  orderRow ?? {},
                  ['createdAt', 'invoiceDate', 'date'],
                  '',
                ),
              )}
            </p>
          </div>
          <div className="rounded-lg border border-border-default px-3 py-2">
            <p className="text-xs text-content-tertiary">Order Status</p>
            <p className="text-sm font-medium text-content-primary">
              {orderRow ? formatOrderStatusLabel(orderRow) : '—'}
            </p>
          </div>
          <div className="rounded-lg border border-border-default px-3 py-2">
            <p className="text-xs text-content-tertiary">Payment Status</p>
            <p className="text-sm font-medium text-content-primary">
              {orderRow ? formatPaymentStatusLabel(orderRow) : '—'}
            </p>
          </div>
          {isRefundedBill ? (
            <div className="rounded-lg border border-border-default px-3 py-2">
              <p className="text-xs text-content-tertiary">Returned Amount</p>
              <p className="text-sm font-medium text-content-primary">
                LKR {formatMoney(returnedAmount)}
              </p>
            </div>
          ) : null}
          <div className="rounded-lg border border-border-default px-3 py-2">
            <p className="text-xs text-content-tertiary">Order Placed By</p>
            <p className="text-sm font-medium text-content-primary">
              {resolvePersonName(orderRow, 'placedBy')}
            </p>
          </div>
          <div className="rounded-lg border border-border-default px-3 py-2">
            <p className="text-xs text-content-tertiary">Payment Received By</p>
            <p className="text-sm font-medium text-content-primary">
              {resolvePersonName(orderRow, 'receivedBy')}
            </p>
          </div>
          <div className="rounded-lg border border-border-default px-3 py-2">
            <p className="text-xs text-content-tertiary">Payment Method</p>
            <p className="text-sm font-medium text-content-primary">
              {formatPaymentMethodLabel(orderRow)}
            </p>
          </div>
          <div className="rounded-lg border border-border-default px-3 py-2">
            <p className="text-xs text-content-tertiary">Customer</p>
            <p className="text-sm font-medium text-content-primary">
              {resolveCustomer(orderRow)}
            </p>
          </div>
          <div className="rounded-lg border border-border-default px-3 py-2">
            <p className="text-xs text-content-tertiary">Customer Mobile</p>
            <p className="text-sm font-medium text-content-primary">
              {resolveCustomerMobile(orderRow)}
            </p>
          </div>
          <div className="rounded-lg border border-border-default px-3 py-2 md:col-span-2 xl:col-span-2 2xl:col-span-2">
            <p className="text-xs text-content-tertiary">Remarks</p>
            <p className="text-sm font-medium whitespace-pre-wrap text-content-primary">
              {getField(orderRow ?? {}, ['remarks', 'notes', 'remark'])}
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section className="space-y-3 rounded-xl border border-gray-200 p-4 xl:col-span-2 dark:border-gray-800">
          <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Order Items
          </h2>
          <AdminTableFrame>
            <Table className="divide-y divide-gray-200 dark:divide-gray-700">
              <TableHeader>
                <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  <TableCell isHeader className="px-3 py-3">
                    Item SKU
                  </TableCell>
                  <TableCell isHeader className="px-3 py-3">
                    Item Name
                  </TableCell>
                  <TableCell isHeader className="px-3 py-3 text-right">
                    Price
                  </TableCell>
                  <TableCell isHeader className="px-3 py-3 text-right">
                    Quantity
                  </TableCell>
                  <TableCell isHeader className="px-3 py-3 text-right">
                    Discount
                  </TableCell>
                  <TableCell isHeader className="px-3 py-3 text-right">
                    Net Amount
                  </TableCell>
                  <TableCell isHeader className="px-3 py-3 text-right">
                    Returned Amount
                  </TableCell>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                {itemRows.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                    >
                      No line items available for this order.
                    </TableCell>
                  </TableRow>
                ) : (
                  itemRows.map((row, index) => (
                    <TableRow
                      key={`${getField(row, ['id', 'itemId'], `item-${index + 1}`)}-${index}`}
                    >
                      <TableCell className="px-3 py-3 text-sm text-gray-700 dark:text-gray-200">
                        {getField(row, [
                          'menuItemSku',
                          'menuItemId',
                          'itemId',
                          'id',
                        ])}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                        <div className="font-medium">
                          {getField(row, [
                            'menuItemName',
                            'itemName',
                            'name',
                            'productName',
                            'title',
                          ])}
                        </div>
                        {resolveItemAddons(row).length > 0 ? (
                          <div className="mt-1 space-y-0.5 text-xs text-gray-500 dark:text-gray-400">
                            {resolveItemAddons(row).map((addon) => (
                              <div key={addon.id}>
                                + {addon.name}
                                {addon.quantity > 1
                                  ? ` x${addon.quantity}`
                                  : ''}
                                {addon.totalPrice > 0
                                  ? ` · LKR ${formatMoney(addon.totalPrice)}`
                                  : ''}
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right text-sm text-gray-600 dark:text-gray-300">
                        {formatMoney(
                          row.price ??
                            row.unitPrice ??
                            row.unit_price ??
                            row.sellingPrice,
                        )}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right text-sm text-gray-600 dark:text-gray-300">
                        {formatMoney(row.qty ?? row.quantity ?? 0)}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right text-sm text-gray-600 dark:text-gray-300">
                        {formatMoney(row.discount)}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right text-sm text-gray-800 dark:text-gray-100">
                        {formatMoney(
                          row.netAmount ??
                            row.netTotal ??
                            row.total ??
                            row.amount,
                        )}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right text-sm text-gray-800 dark:text-gray-100">
                        {formatMoney(row.returnedAmount)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </AdminTableFrame>
        </section>

        <div className="space-y-4">
          <section className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
            <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              Billing Summary
            </h2>
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-gray-500 dark:text-gray-400">
                  Bill Total
                </span>
                <span className="text-right font-medium text-gray-800 dark:text-gray-100">
                  LKR {formatMoney(billingSummary.billTotal)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 dark:text-gray-400">
                  Bill Discount
                </span>
                <span className="text-right font-medium text-gray-800 dark:text-gray-100">
                  LKR {formatMoney(billingSummary.billDiscount)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 dark:text-gray-400">
                  VAT Amount
                </span>
                <span className="text-right font-medium text-gray-800 dark:text-gray-100">
                  LKR {formatMoney(billingSummary.vatAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 dark:text-gray-400">
                  Service Charge
                </span>
                <span className="text-right font-medium text-gray-800 dark:text-gray-100">
                  LKR {formatMoney(billingSummary.serviceCharge)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-500 dark:text-gray-400">
                  Extra Charges
                </span>
                <span className="text-right font-medium text-gray-800 dark:text-gray-100">
                  LKR {formatMoney(billingSummary.extraCharges)}
                </span>
              </div>
              <div className="mt-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 dark:border-brand-500/30 dark:bg-brand-500/10">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-brand-700 dark:text-brand-300">
                    Total Amount
                  </span>
                  <span className="text-right text-base font-bold text-brand-700 dark:text-brand-200">
                    LKR {formatMoney(billingSummary.totalAmount)}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {orderRow &&
            (Array.isArray(orderRow.payments) ||
              Array.isArray(resolveObject(orderRow.order)?.payments) ||
              Array.isArray(orderRow.refunds) ||
              Array.isArray(resolveObject(orderRow.order)?.refunds)) &&
            (() => {
              const payments = Array.isArray(orderRow.payments)
                ? resolveLedgerEntries(orderRow.payments)
                : resolveLedgerEntries(resolveObject(orderRow.order)?.payments);

              const refunds = Array.isArray(orderRow.refunds)
                ? resolveLedgerEntries(orderRow.refunds)
                : resolveLedgerEntries(resolveObject(orderRow.order)?.refunds);

              if (payments.length === 0 && refunds.length === 0) return null;

              return (
                <section className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
                  <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
                    Payments & Refunds
                  </h2>
                  <div className="space-y-2 text-sm divide-y divide-gray-100 dark:divide-gray-800">
                    {payments.map((payment, idx) => (
                      <div
                        key={`p-${payment.id || idx}`}
                        className="flex items-center justify-between pt-2 first:pt-0"
                      >
                        <div>
                          <span className="font-medium text-gray-800 dark:text-gray-200">
                            {formatPaymentMethodCode(payment.method ?? '')}
                          </span>
                          {payment.createdAt && (
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                              {formatDateTimeForDisplay(
                                new Date(payment.createdAt),
                              )}
                            </p>
                          )}
                        </div>
                        <span className="font-medium text-brand-600 dark:text-brand-400">
                          LKR {formatMoney(payment.amount)}
                        </span>
                      </div>
                    ))}
                    {refunds.map((refund, idx) => (
                      <div
                        key={`r-${refund.id || idx}`}
                        className="flex items-center justify-between pt-2 first:pt-0"
                      >
                        <div>
                          <span className="font-medium text-gray-800 dark:text-gray-200">
                            Refund (
                            {formatPaymentMethodCode(refund.method ?? '')})
                          </span>
                          {refund.createdAt && (
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                              {formatDateTimeForDisplay(
                                new Date(refund.createdAt),
                              )}
                            </p>
                          )}
                        </div>
                        <span className="font-medium text-red-600 dark:text-red-400">
                          - LKR {formatMoney(refund.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })()}
        </div>
      </div>

      <Modal
        isOpen={isVoidModalOpen}
        onClose={() => setIsVoidModalOpen(false)}
        className="max-w-md p-5 sm:p-6"
      >
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Confirm Void
          </h3>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Are you sure you want to void this invoice? This will restore
            inventory for consumed items.
          </p>
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsVoidModalOpen(false)}
              disabled={isVoiding}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleVoid}
              disabled={isVoiding}
            >
              {isVoiding ? 'Voiding...' : 'Confirm Void'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={isWasteModalOpen}
        onClose={() => setIsWasteModalOpen(false)}
        className="max-w-md p-5 sm:p-6"
      >
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Mark as Waste
          </h3>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Provide a reason for marking this invoice as waste.
          </p>
          <div className="space-y-1.5">
            <label
              htmlFor="waste-reason"
              className="text-xs font-medium text-gray-600 dark:text-gray-400"
            >
              Reason
            </label>
            <textarea
              id="waste-reason"
              value={wasteReasonInput}
              onChange={(e) => setWasteReasonInput(e.target.value)}
              className="min-h-24 w-full rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
              placeholder="Enter waste reason"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsWasteModalOpen(false)}
              disabled={isWasting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleWaste}
              disabled={isWasting}
            >
              {isWasting ? 'Saving...' : 'Confirm Waste'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={isRefundModalOpen}
        onClose={() => setIsRefundModalOpen(false)}
        className="max-w-md p-5 sm:p-6"
      >
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Confirm Refund
          </h3>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Select return quantity per item. Refund is computed as unit price x
            return quantity.
          </p>
          <div className="max-h-72 space-y-2 overflow-y-auto rounded-lg border border-gray-200 p-2 dark:border-gray-700">
            {refundItems.length === 0 ? (
              <p className="px-2 py-3 text-sm text-gray-500 dark:text-gray-400">
                No refundable items available.
              </p>
            ) : (
              refundItems.map((item) => (
                <div
                  key={item.orderLineId}
                  className="grid grid-cols-12 items-center gap-2 rounded-md border border-gray-100 p-2 dark:border-gray-800"
                >
                  <div className="col-span-7">
                    <p className="text-sm font-medium text-gray-800 dark:text-gray-100">
                      {item.name}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Max: {item.maxQty} | Unit: LKR{' '}
                      {formatMoney(item.unitPrice)}
                    </p>
                  </div>
                  <div className="col-span-5">
                    <input
                      type="number"
                      min={0}
                      max={item.maxQty}
                      step={1}
                      value={item.returnQty}
                      onChange={(e) =>
                        updateRefundQty(
                          item.orderLineId,
                          Number(e.target.value),
                        )
                      }
                      className="h-9 w-full rounded-lg border border-gray-300 bg-transparent px-2 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                    />
                  </div>
                </div>
              ))
            )}
          </div>

          {refundItems.reduce(
            (acc, item) => acc + item.returnQty * item.unitPrice,
            0,
          ) > 0 && (
            <div className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800/50">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  Refund Methods
                </span>
                <span className="text-sm font-bold text-brand-600 dark:text-brand-400">
                  Total: LKR{' '}
                  {formatMoney(
                    refundItems.reduce(
                      (acc, item) => acc + item.returnQty * item.unitPrice,
                      0,
                    ),
                  )}
                </span>
              </div>
              {refundMethodsState.map((rm, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    value={rm.method}
                    onChange={(e) => {
                      const newArr = [...refundMethodsState];
                      newArr[idx].method = e.target.value;
                      setRefundMethodsState(newArr);
                    }}
                    className="h-9 w-1/2 rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                  >
                    <option value="CASH">Cash</option>
                    <option value="CARD">Card</option>
                    <option value="BANK">Bank</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    value={rm.amount || ''}
                    onChange={(e) => {
                      const newArr = [...refundMethodsState];
                      newArr[idx].amount = Number(e.target.value);
                      setRefundMethodsState(newArr);
                    }}
                    placeholder="Amount"
                    className="h-9 w-1/2 rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                  />
                  {refundMethodsState.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setRefundMethodsState(
                          refundMethodsState.filter((_, i) => i !== idx),
                        )
                      }
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 text-red-500 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-900/30"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setRefundMethodsState([
                    ...refundMethodsState,
                    { method: 'CASH', amount: 0 },
                  ])
                }
                className="mt-2 text-xs font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300"
              >
                + Add Payment Method
              </button>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsRefundModalOpen(false)}
              disabled={isRefunding}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleRefund}
              disabled={isRefunding}
            >
              {isRefunding ? 'Processing...' : 'Confirm Refund'}
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
