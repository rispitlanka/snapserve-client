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
import ClientTablePagination from '@/components/common/ClientTablePagination';
import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import ReceiptPreviewModal from '@/components/cashier/pos/components/ReceiptPreviewModal';
import {
  clearPosBillPrintCache,
  renderOrderBillHtml,
} from '@/components/cashier/pos/domain/pos.print';
import WhatsAppPhoneModal from '@/components/common/WhatsAppPhoneModal';
import {
  DocsIcon,
  DollarLineIcon,
  EyeIcon,
  PendingIcon,
  PlusIcon,
  PrinterIcon,
  ReceiptIcon,
  ShootingStarIcon,
} from '@/icons';
import { ROLE_DASHBOARD_ROUTE, getAuthSession } from '@/lib/auth';
import { formatDateTimeForDisplay, formatSaleTypeLabel } from '@/lib/format';
import { openPrintWindow } from '@/lib/print/openPrintWindow';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import {
  derivePaymentSummaryFromSalesRows,
  fetchCurrentAccountOrders,
  fetchOrderById,
  fetchOrderSalesRows,
  fetchPaymentSummary,
  toDateInputValue,
} from '@/lib/sales/api';
import {
  formatPaymentStatusLabel,
  formatSaleStatusLabel,
  formatSalesSummaryPaymentStatusCell,
} from '@/lib/sales/format';
import {
  buildPosBillWhatsAppMessage,
  openWhatsAppShare,
  resolvePublicBillLink,
  sanitizeWhatsAppPhone,
  type PosBillShareSnapshot,
} from '@/lib/whatsapp/pos-bill-share';
import {
  buildSalesBillShareSnapshot,
  resolveRestaurantName,
} from '@/lib/whatsapp/sales-bill-share';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

const summaryHeaderSortClass =
  'h-10 min-w-48 rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

const summaryInlineFieldClass =
  'h-10! w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 md:max-w-sm';

const SALES_ROLES = ['admin', 'cashier'] as const;

type SalesSortOption = 'recent' | 'invoice' | 'type' | 'payment_status';

type CompactSummaryCard = {
  title: string;
  value: string;
  iconClassName: string;
  icon: ReactNode;
};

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

const toNumber = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
};

const formatMoney = (value: unknown) =>
  toNumber(value).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const summaryValue = (
  record: Record<string, unknown> | null,
  keys: string[],
): string => {
  if (!record) return formatMoney(0);
  for (const key of keys) {
    if (record[key] !== undefined && record[key] !== null) {
      return formatMoney(record[key]);
    }
  }
  return formatMoney(0);
};

const actionIconButtonClass =
  'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-300 text-gray-600 transition hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/10';

const formatInvoiceDisplay = (rawInvoiceId: string): string => {
  if (!rawInvoiceId || rawInvoiceId === '—') return rawInvoiceId;

  const segments = rawInvoiceId
    .split(/[-_]+/)
    .map((segment) => segment.trim())
    .filter(Boolean);
  const targetSegment =
    segments[2] ?? segments[segments.length - 1] ?? rawInvoiceId;
  return targetSegment.slice(-5);
};

const resolveCashierName = (
  session: ReturnType<typeof getAuthSession>,
): string => {
  if (!session) return 'Cashier';
  const user = session.user as Record<string, unknown>;
  for (const key of ['name', 'fullName', 'displayName', 'email']) {
    const value = user[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return 'Cashier';
};

const resolvePrintOrderId = (row: Record<string, unknown>): string =>
  getField(row, ['id', 'saleOrderId', 'orderId', 'order_id'], '');

const orderHasLineItems = (order: Record<string, unknown>): boolean => {
  const roots = [order, order.order, order.data].filter(
    (node): node is Record<string, unknown> =>
      Boolean(node) && typeof node === 'object' && !Array.isArray(node),
  );
  for (const root of roots) {
    for (const key of [
      'orderLines',
      'lines',
      'orderLineItems',
      'lineItems',
      'items',
      'orderItems',
    ]) {
      const candidate = root[key];
      if (Array.isArray(candidate) && candidate.length > 0) return true;
    }
  }
  return false;
};

export default function SalesSummaryClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [activeRole, setActiveRole] = useState<
    (typeof SALES_ROLES)[number] | null
  >(null);
  const [salesRows, setSalesRows] = useState<Array<Record<string, unknown>>>(
    [],
  );
  const [paymentSummary, setPaymentSummary] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOption, setSortOption] = useState<SalesSortOption>('recent');
  const [typeFilter, setTypeFilter] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [isBillPreviewOpen, setIsBillPreviewOpen] = useState(false);
  const [billPreviewHtml, setBillPreviewHtml] = useState('');
  const [isPrintingBill, setIsPrintingBill] = useState(false);
  const [printingOrderId, setPrintingOrderId] = useState('');
  const [sharingOrderId, setSharingOrderId] = useState('');
  const [isWhatsAppPhoneModalOpen, setIsWhatsAppPhoneModalOpen] =
    useState(false);
  const [whatsAppPhoneInput, setWhatsAppPhoneInput] = useState('');
  const [pendingWhatsAppSnapshot, setPendingWhatsAppSnapshot] =
    useState<PosBillShareSnapshot | null>(null);

  const attemptWhatsAppShare = useCallback(
    (snapshot: PosBillShareSnapshot, phone?: string) => {
      const normalizedPhone =
        phone?.trim() || snapshot.customerPhone?.trim() || '';
      const origin =
        typeof window !== 'undefined' ? window.location.origin : undefined;
      const message = buildPosBillWhatsAppMessage(snapshot, { origin });

      if (
        !resolvePublicBillLink(
          snapshot.invoiceId || snapshot.orderId,
          snapshot.restaurantId,
          origin,
        )
      ) {
        toast.error('Could not build a public bill link for this order.');
        return;
      }

      if (!sanitizeWhatsAppPhone(normalizedPhone)) {
        setPendingWhatsAppSnapshot(snapshot);
        setWhatsAppPhoneInput(normalizedPhone.replace(/[\s\-+]/g, ''));
        setIsWhatsAppPhoneModalOpen(true);
        return;
      }

      try {
        openWhatsAppShare(normalizedPhone, message);
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to open WhatsApp.',
        );
      }
    },
    [],
  );

  const closeWhatsAppPhoneModal = useCallback(() => {
    setIsWhatsAppPhoneModalOpen(false);
    setWhatsAppPhoneInput('');
    setPendingWhatsAppSnapshot(null);
  }, []);

  const confirmWhatsAppPhoneShare = useCallback(() => {
    if (!pendingWhatsAppSnapshot) {
      toast.error('Bill details are no longer available. Try again.');
      closeWhatsAppPhoneModal();
      return;
    }

    const phone = whatsAppPhoneInput.trim();
    if (!sanitizeWhatsAppPhone(phone)) {
      toast.error(
        'Enter a valid phone number with country code (e.g. 94771234567).',
      );
      return;
    }

    try {
      openWhatsAppShare(
        phone,
        buildPosBillWhatsAppMessage(pendingWhatsAppSnapshot, {
          origin:
            typeof window !== 'undefined' ? window.location.origin : undefined,
        }),
      );
      closeWhatsAppPhoneModal();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to open WhatsApp.',
      );
    }
  }, [closeWhatsAppPhoneModal, pendingWhatsAppSnapshot, whatsAppPhoneInput]);

  const handleShareViaWhatsApp = useCallback(
    async (row: Record<string, unknown>) => {
      const session = getAuthSession();
      if (!session?.accessToken) {
        toast.error('Session not found.');
        return;
      }

      const orderId = resolvePrintOrderId(row);
      if (!orderId) {
        toast.error('Order ID not found for this sale.');
        return;
      }

      setSharingOrderId(orderId);
      try {
        let order = row;
        if (!orderHasLineItems(row)) {
          const fetched = await fetchOrderById(session.accessToken, orderId);
          if (!fetched) {
            toast.error('Failed to load order details for sharing.');
            return;
          }
          order = fetched;
        }

        const invoiceId = getField(row, ['invoiceId', 'id'], '');
        const snapshot = buildSalesBillShareSnapshot({
          order,
          orderId,
          restaurantName: resolveRestaurantName(session),
          billNumber: invoiceId ? `ORD-${invoiceId.slice(0, 8)}` : undefined,
          origin:
            typeof window !== 'undefined' ? window.location.origin : undefined,
          restaurantId: session.user.restaurantId,
        });

        if (snapshot.orderSummaryLines.length === 0) {
          toast.error('No order items available to share.');
          return;
        }

        attemptWhatsAppShare(snapshot);
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : 'Failed to prepare WhatsApp message.',
        );
      } finally {
        setSharingOrderId('');
      }
    },
    [attemptWhatsAppShare],
  );

  const closeBillPreviewModal = useCallback(() => {
    setIsBillPreviewOpen(false);
    setBillPreviewHtml('');
  }, []);

  const handlePrintBill = useCallback(async (row: Record<string, unknown>) => {
    const session = getAuthSession();
    if (!session?.accessToken) {
      toast.error('Session not found.');
      return;
    }

    const orderId = resolvePrintOrderId(row);
    if (!orderId) {
      toast.error('Order ID not found for this sale.');
      return;
    }

    setPrintingOrderId(orderId);
    try {
      let order = row;
      if (!orderHasLineItems(row)) {
        const fetched = await fetchOrderById(session.accessToken, orderId);
        if (!fetched) {
          toast.error('Failed to load order details for printing.');
          return;
        }
        order = fetched;
      }

      const invoiceId = getField(row, ['invoiceId', 'id'], '');
      clearPosBillPrintCache();
      const html = await renderOrderBillHtml(session.accessToken, order, {
        cashierName: resolveCashierName(session),
        invoiceNumber: invoiceId ? `ORD-${invoiceId.slice(0, 8)}` : undefined,
      });

      if (!html.trim()) {
        toast.error('Bill preview is empty.');
        return;
      }

      setBillPreviewHtml(html);
      setIsBillPreviewOpen(true);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to load bill preview.',
      );
    } finally {
      setPrintingOrderId('');
    }
  }, []);

  const handlePrintBillPreview = useCallback(async () => {
    const html = billPreviewHtml.trim();
    if (!html) {
      toast.error('Nothing to print.');
      return;
    }

    setIsPrintingBill(true);
    try {
      openPrintWindow(html, 'Bill');
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to print bill.',
      );
    } finally {
      window.setTimeout(() => setIsPrintingBill(false), 600);
    }
  }, [billPreviewHtml]);

  useEffect(() => {
    const initialize = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace('/signin');
        return;
      }
      if (
        !SALES_ROLES.includes(session.user.role as (typeof SALES_ROLES)[number])
      ) {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }
      const role = session.user.role as (typeof SALES_ROLES)[number];

      setSessionReady(true);
      setActiveRole(role);
      setIsLoading(true);
      setError('');

      try {
        const today = toDateInputValue(new Date());
        const [rows, summaryResponse] = await Promise.all([
          role === 'cashier'
            ? fetchCurrentAccountOrders(session.accessToken)
            : fetchOrderSalesRows(session.accessToken),
          fetchPaymentSummary(
            session.accessToken,
            { startDate: today, endDate: today },
            {
              skipDashboard: role === 'cashier',
            },
          ),
        ]);

        setSalesRows(rows);
        setPaymentSummary(
          summaryResponse ?? derivePaymentSummaryFromSalesRows(rows),
        );
      } catch (loadError) {
        const fallbackMessage =
          role === 'cashier'
            ? 'Failed to load current account orders.'
            : 'Failed to load sales.';
        setError(
          loadError instanceof Error ? loadError.message : fallbackMessage,
        );
      } finally {
        setIsLoading(false);
      }
    };

    void initialize();
  }, [router]);

  const filtered = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return salesRows;

    return salesRows.filter((row) => {
      const searchable = [
        getField(row, ['invoiceId', 'id']),
        getField(row, ['invoiceDate', 'createdAt']),
        getField(row, ['type', 'saleType']),
        formatSalesSummaryPaymentStatusCell(row),
        formatPaymentStatusLabel(row),
        formatSaleStatusLabel(row),
        getField(row, ['remarks']),
        String(toNumber(row.totalAmount)),
        String(toNumber(row.netAmount)),
      ]
        .join(' ')
        .toLowerCase();

      return searchable.includes(query);
    });
  }, [salesRows, searchQuery]);

  const saleTypeOptions = useMemo(() => {
    const types = new Set<string>();
    for (const row of salesRows) {
      const type = getField(row, ['type', 'saleType'], '');
      if (type && type !== '—') types.add(type);
    }
    return [...types].sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' }),
    );
  }, [salesRows]);

  const paymentStatusOptions = useMemo(() => {
    const statuses = new Set<string>();
    for (const row of salesRows) {
      const status = formatPaymentStatusLabel(row);
      if (status && status !== '—') statuses.add(status);
    }
    return [...statuses].sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' }),
    );
  }, [salesRows]);

  const categoryFiltered = useMemo(() => {
    if (sortOption === 'type' && typeFilter) {
      return filtered.filter(
        (row) => getField(row, ['type', 'saleType']) === typeFilter,
      );
    }
    if (sortOption === 'payment_status' && paymentStatusFilter) {
      return filtered.filter(
        (row) => formatPaymentStatusLabel(row) === paymentStatusFilter,
      );
    }
    return filtered;
  }, [filtered, paymentStatusFilter, sortOption, typeFilter]);

  const sorted = useMemo(() => {
    const list = [...categoryFiltered];

    const rowTs = (r: Record<string, unknown>) => {
      const parsed = Date.parse(getField(r, ['invoiceDate', 'createdAt'], ''));
      return Number.isFinite(parsed) ? parsed : 0;
    };

    if (sortOption === 'invoice') {
      list.sort((a, b) =>
        getField(a, ['invoiceId', 'id']).localeCompare(
          getField(b, ['invoiceId', 'id']),
          undefined,
          {
            sensitivity: 'base',
          },
        ),
      );
    } else {
      list.sort((a, b) => rowTs(b) - rowTs(a));
    }

    return list;
  }, [categoryFiltered, sortOption]);

  const summaryCards = useMemo<CompactSummaryCard[]>(() => {
    return [
      {
        title: 'Payment received',
        value: summaryValue(paymentSummary, [
          'paymentReceived',
          'payment_received',
          'totalAmount',
          'total_amount',
        ]),
        iconClassName:
          'bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400',
        icon: <DollarLineIcon className="size-4" />,
      },
      {
        title: 'Cash payment',
        value: summaryValue(paymentSummary, [
          'cashPayment',
          'cash_payment',
          'cash',
        ]),
        iconClassName:
          'bg-success-50 text-success-600 dark:bg-success-500/10 dark:text-success-400',
        icon: <ShootingStarIcon className="size-4" />,
      },
      {
        title: 'Card payment',
        value: summaryValue(paymentSummary, [
          'cardPayment',
          'card_payment',
          'card',
        ]),
        iconClassName:
          'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400',
        icon: <ReceiptIcon className="size-4" />,
      },
      {
        title: 'Bank transfer',
        value: summaryValue(paymentSummary, [
          'bankTransfer',
          'bank_transfer',
          'bank',
        ]),
        iconClassName:
          'bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300',
        icon: <DocsIcon className="size-4" />,
      },
      {
        title: 'Credit sales',
        value: summaryValue(paymentSummary, [
          'creditSales',
          'credit_sales',
          'credit',
        ]),
        iconClassName:
          'bg-warning-50 text-warning-600 dark:bg-warning-500/10 dark:text-warning-400',
        icon: <PendingIcon className="size-4" />,
      },
      {
        title: 'Total refunds',
        value: summaryValue(paymentSummary, [
          'totalRefunds',
          'total_refunds',
          'refundAmount',
          'refund_amount',
        ]),
        iconClassName:
          'bg-error-50 text-error-600 dark:bg-error-500/10 dark:text-error-400',
        icon: <DocsIcon className="size-4" />,
      },
      // {
      //   title: "Redeemed loyalty",
      //   value: formatMoney(loyaltyRedeemedFromRows(salesRows)),
      //   iconClassName: "bg-fuchsia-50 text-fuchsia-600 dark:bg-fuchsia-500/10 dark:text-fuchsia-400",
      //   icon: <BoltIcon className="size-4" />,
      // },
    ];
  }, [paymentSummary]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const effectivePage = Math.min(Math.max(1, page), totalPages);
  const paged = useClientPagedSlice(sorted, effectivePage, pageSize);

  if (!sessionReady) return <AppLoader message="Loading sales..." />;
  if (isLoading && salesRows.length === 0)
    return <AppLoader message="Loading sales..." />;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        <h1 className="min-w-0 shrink-0 text-2xl font-semibold text-gray-800 dark:text-white/90">
          Sales Summary
        </h1>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-4 lg:min-w-0 lg:flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-gray-400">
              Sort
            </span>
            <select
              id="sales-summary-sort"
              value={sortOption}
              onChange={(event) => {
                setSortOption(event.target.value as SalesSortOption);
                setTypeFilter('');
                setPaymentStatusFilter('');
                setPage(1);
              }}
              className={summaryHeaderSortClass}
            >
              <option value="recent">Recent</option>
              <option value="invoice">Invoice</option>
              <option value="type">Type</option>
              <option value="payment_status">Payment status</option>
            </select>
          </div>
          {activeRole === 'cashier' ? (
            <Button
              type="button"
              size="sm"
              className="shrink-0"
              startIcon={<PlusIcon className="size-4" />}
              onClick={() => router.push('/pos')}
            >
              Add
            </Button>
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {summaryCards.map((card) => (
          <div
            key={card.title}
            className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4 dark:border-gray-800 dark:bg-white/5"
          >
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:h-8 sm:w-8 ${card.iconClassName}`}
              >
                {card.icon}
              </span>
              <p className="line-clamp-2 text-[11px] font-medium leading-tight text-gray-600 sm:text-xs dark:text-gray-400">
                {card.title}
              </p>
            </div>
            <p className="mt-2 break-words text-base font-semibold leading-tight tracking-tight text-gray-900 sm:text-lg md:text-xl dark:text-white/90">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
        <div className="border-b border-gray-200 p-4 dark:border-gray-800">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
                Sales Orders
              </h2>
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {sorted.length} order(s)
            </p>
          </div>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Input
              id="sales-summary-search"
              type="text"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Invoice ID, type, payment status, amounts, remarks..."
              className={`${summaryInlineFieldClass} sm:shrink-0`}
            />
            {sortOption === 'type' ? (
              <select
                id="sales-summary-type-filter"
                value={typeFilter}
                onChange={(event) => {
                  setTypeFilter(event.target.value);
                  setPage(1);
                }}
                className={`${summaryInlineFieldClass} sm:ml-auto`}
                aria-label="Filter by type"
              >
                <option value="">All types</option>
                {saleTypeOptions.map((type) => (
                  <option key={type} value={type}>
                    {formatSaleTypeLabel(type)}
                  </option>
                ))}
              </select>
            ) : null}
            {sortOption === 'payment_status' ? (
              <select
                id="sales-summary-payment-status-filter"
                value={paymentStatusFilter}
                onChange={(event) => {
                  setPaymentStatusFilter(event.target.value);
                  setPage(1);
                }}
                className={`${summaryInlineFieldClass} sm:ml-auto`}
                aria-label="Filter by payment status"
              >
                <option value="">All statuses</option>
                {paymentStatusOptions.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            ) : null}
          </div>
        </div>

        <div className="p-4">
          <AdminTableFrame>
            <Table className="min-w-300 divide-y divide-gray-200 dark:divide-gray-700">
              <TableHeader>
                <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                    #
                  </TableCell>
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                    Invoice ID
                  </TableCell>
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                    Invoice date
                  </TableCell>
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                    Type
                  </TableCell>
                  <TableCell
                    isHeader
                    className="whitespace-nowrap px-3 py-3 text-right"
                  >
                    Total amount
                  </TableCell>
                  <TableCell
                    isHeader
                    className="whitespace-nowrap px-3 py-3 text-right"
                  >
                    Discount
                  </TableCell>
                  <TableCell
                    isHeader
                    className="whitespace-nowrap px-3 py-3 text-right"
                  >
                    Net amount
                  </TableCell>
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                    Payment status
                  </TableCell>
                  <TableCell isHeader className="min-w-32 px-3 py-3">
                    Remarks
                  </TableCell>
                  <TableCell
                    isHeader
                    className="whitespace-nowrap px-3 py-3 text-right"
                  >
                    Actions
                  </TableCell>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                {isLoading ? (
                  <TableRow>
                    <TableCell
                      colSpan={10}
                      className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                    >
                      {activeRole === 'cashier'
                        ? 'Loading current account orders...'
                        : 'Loading sales...'}
                    </TableCell>
                  </TableRow>
                ) : salesRows.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={10}
                      className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                    >
                      {activeRole === 'cashier'
                        ? 'No current account orders found.'
                        : 'No sales found.'}
                    </TableCell>
                  </TableRow>
                ) : sorted.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={10}
                      className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                    >
                      No sales match your search.
                    </TableCell>
                  </TableRow>
                ) : (
                  paged.slice.map((row, idx) => {
                    const rowNum = (paged.safePage - 1) * pageSize + idx + 1;
                    const rowId = getField(row, ['id'], '');
                    const detailsRouteId = getField(
                      row,
                      ['invoiceId', 'saleOrderId', 'id'],
                      '',
                    );
                    const printOrderId = resolvePrintOrderId(row);

                    return (
                      <TableRow
                        key={`${rowId || detailsRouteId || 'sale'}-${idx}`}
                        className="hover:bg-gray-50/70 dark:hover:bg-white/5"
                      >
                        <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {rowNum}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-brand-600 dark:text-brand-400">
                          {formatInvoiceDisplay(
                            getField(row, ['invoiceId', 'id']),
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {formatDateTimeForDisplay(
                            getField(row, ['invoiceDate', 'createdAt'], ''),
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {formatSaleTypeLabel(
                            getField(row, ['type', 'saleType']),
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-right text-sm text-gray-800 dark:text-gray-100">
                          {formatMoney(row.totalAmount)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-right text-sm text-gray-800 dark:text-gray-100">
                          {formatMoney(row.discount)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-right text-sm text-gray-800 dark:text-gray-100">
                          {formatMoney(row.netAmount)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          <span className="inline-flex items-center rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs font-medium text-gray-700 dark:border-gray-700 dark:bg-white/5 dark:text-gray-200">
                            {formatSalesSummaryPaymentStatusCell(row)}
                          </span>
                        </TableCell>
                        <TableCell className="max-w-xs truncate px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {getField(row, ['remarks'])}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              className={actionIconButtonClass}
                              aria-label="Share via WhatsApp"
                              title="Share via WhatsApp"
                              disabled={
                                !printOrderId || sharingOrderId === printOrderId
                              }
                              onClick={() => {
                                void handleShareViaWhatsApp(row);
                              }}
                            >
                              <WhatsAppIcon className="size-4" />
                            </button>
                            <button
                              type="button"
                              className={actionIconButtonClass}
                              aria-label="Print invoice"
                              title="Print invoice"
                              disabled={
                                !printOrderId ||
                                printingOrderId === printOrderId
                              }
                              onClick={() => {
                                void handlePrintBill(row);
                              }}
                            >
                              <PrinterIcon className="size-4" />
                            </button>
                            <button
                              type="button"
                              className={actionIconButtonClass}
                              aria-label="View invoice"
                              title="View invoice"
                              disabled={!detailsRouteId}
                              onClick={() => {
                                if (detailsRouteId)
                                  router.push(
                                    `/manage-sales/${encodeURIComponent(detailsRouteId)}`,
                                  );
                              }}
                            >
                              <EyeIcon className="size-4" />
                            </button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </AdminTableFrame>
        </div>
      </div>

      {!isLoading && sorted.length > 0 ? (
        <ClientTablePagination
          page={paged.safePage}
          totalPages={paged.totalPages}
          totalItems={paged.total}
          pageSize={pageSize}
          rangeFrom={paged.rangeFrom}
          rangeTo={paged.rangeTo}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          disabled={isLoading}
        />
      ) : null}

      <ReceiptPreviewModal
        isOpen={isBillPreviewOpen}
        title="Bill Preview"
        html={billPreviewHtml}
        isPrinting={isPrintingBill}
        onClose={closeBillPreviewModal}
        onPrint={handlePrintBillPreview}
      />

      <WhatsAppPhoneModal
        isOpen={isWhatsAppPhoneModalOpen}
        value={whatsAppPhoneInput}
        onChange={setWhatsAppPhoneInput}
        onClose={closeWhatsAppPhoneModal}
        onConfirm={confirmWhatsAppPhoneShare}
      />
    </section>
  );
}
