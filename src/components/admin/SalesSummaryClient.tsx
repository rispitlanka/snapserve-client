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
import {
  formatDateTimeForDisplay,
  formatMoney,
  formatSaleTypeLabel,
} from '@/lib/format';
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
  attachPublicBillLink,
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
  'h-10 w-full rounded-lg border border-border-default bg-transparent px-3 py-2 text-sm text-content-primary shadow-theme-xs focus:border-border-focus focus:outline-hidden focus:ring-3 focus:ring-brand-primary/10 min-[700px]:min-w-48 min-[700px]:w-auto';

const summaryInlineFieldClass =
  'h-10! w-full rounded-lg border border-border-default bg-transparent px-4 py-2 text-sm text-content-primary shadow-theme-xs focus:border-border-focus focus:outline-hidden focus:ring-3 focus:ring-brand-primary/10 min-[700px]:max-w-sm';

const SALES_ROLES = ['admin', 'cashier'] as const;

type SalesSortOption =
  | 'recent'
  | 'invoice'
  | 'type'
  | 'payment_complete'
  | 'credit_sale'
  | 'cash_credit';

/** Canonical payment statuses for Sales Summary sort filters. */
const PAYMENT_STATUS_SORT_OPTIONS = [
  {
    value: 'payment_complete',
    label: 'Payment Complete',
  },
  {
    value: 'credit_sale',
    label: 'Credit Sale',
  },
  {
    value: 'cash_credit',
    label: 'Cash + Credit',
  },
] as const satisfies ReadonlyArray<{
  value: SalesSortOption;
  label: string;
}>;

const paymentStatusLabelForSort = (
  sortOption: SalesSortOption,
): string | null => {
  const match = PAYMENT_STATUS_SORT_OPTIONS.find(
    (option) => option.value === sortOption,
  );
  return match?.label ?? null;
};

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
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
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
          snapshot.billToken,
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
        const origin =
          typeof window !== 'undefined' ? window.location.origin : undefined;
        const snapshot = await attachPublicBillLink(
          session.accessToken,
          buildSalesBillShareSnapshot({
            order,
            orderId,
            restaurantName: await resolveRestaurantName(session, order),
            billNumber: invoiceId ? `ORD-${invoiceId.slice(0, 8)}` : undefined,
            origin,
            restaurantId: session.user.restaurantId,
          }),
          origin,
        );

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

      openPrintWindow(html, 'Bill');
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to print bill.',
      );
    } finally {
      setPrintingOrderId('');
    }
  }, []);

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

  const categoryFiltered = useMemo(() => {
    if (sortOption === 'type' && typeFilter) {
      return filtered.filter(
        (row) => getField(row, ['type', 'saleType']) === typeFilter,
      );
    }
    const paymentStatusLabel = paymentStatusLabelForSort(sortOption);
    if (paymentStatusLabel) {
      return filtered.filter(
        (row) => formatPaymentStatusLabel(row) === paymentStatusLabel,
      );
    }
    return filtered;
  }, [filtered, sortOption, typeFilter]);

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
        iconClassName: 'bg-brand-primary-soft text-brand-primary',
        icon: <DollarLineIcon className="size-4" />,
      },
      {
        title: 'Cash payment',
        value: summaryValue(paymentSummary, [
          'cashPayment',
          'cash_payment',
          'cash',
        ]),
        iconClassName: 'bg-feedback-positive-surface text-feedback-positive',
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
          'bg-feedback-informative-surface text-feedback-informative',
        icon: <ReceiptIcon className="size-4" />,
      },
      {
        title: 'Bank transfer',
        value: summaryValue(paymentSummary, [
          'bankTransfer',
          'bank_transfer',
          'bank',
        ]),
        iconClassName: 'bg-surface-subtle text-content-tertiary',
        icon: <DocsIcon className="size-4" />,
      },
      {
        title: 'Credit sales',
        value: summaryValue(paymentSummary, [
          'creditSales',
          'credit_sales',
          'credit',
        ]),
        iconClassName: 'bg-feedback-caution-surface text-feedback-caution',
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
        iconClassName: 'bg-feedback-negative-surface text-feedback-negative',
        icon: <DocsIcon className="size-4" />,
      },
    ];
  }, [paymentSummary]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const effectivePage = Math.min(Math.max(1, page), totalPages);
  const paged = useClientPagedSlice(sorted, effectivePage, pageSize);

  if (!sessionReady) return <AppLoader message="Loading sales..." />;
  if (isLoading && salesRows.length === 0)
    return <AppLoader message="Loading sales..." />;

  return (
    <section className="space-y-6 rounded-2xl border border-border-default bg-surface-base p-4 max-[699px]:p-4 sm:p-6">
      <div className="flex flex-col gap-3 min-[700px]:flex-row min-[700px]:items-center min-[700px]:justify-between">
        <h1 className="min-w-0 shrink-0 text-xl font-semibold text-content-primary max-[699px]:text-lg sm:text-2xl">
          Sales Summary
        </h1>
        <div className="flex w-full flex-col gap-3 max-[699px]:gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-4 min-[700px]:w-auto min-[700px]:flex-1">
          <div className="flex w-full min-w-0 flex-col gap-1.5 max-[699px]:gap-1 min-[700px]:w-auto min-[700px]:flex-row min-[700px]:items-center min-[700px]:gap-2">
            <span className="shrink-0 text-sm font-medium text-content-secondary">
              Sort
            </span>
            <select
              id="sales-summary-sort"
              value={sortOption}
              onChange={(event) => {
                setSortOption(event.target.value as SalesSortOption);
                setTypeFilter('');
                setPage(1);
              }}
              className={summaryHeaderSortClass}
            >
              <option value="recent">Recent</option>
              <option value="invoice">Invoice</option>
              <option value="type">Type</option>
              {PAYMENT_STATUS_SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          {activeRole === 'cashier' ? (
            <Button
              type="button"
              size="sm"
              className="shrink-0 max-[699px]:w-full"
              startIcon={<PlusIcon className="size-4" />}
              onClick={() => router.push('/pos')}
            >
              Add
            </Button>
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-feedback-negative/30 bg-feedback-negative-surface px-4 py-3 text-sm text-feedback-negative">
          {error}
        </div>
      ) : null}

      {/* Mobile: 2×3 · Desktop: 3×2 */}
      <div className="grid grid-cols-2 gap-2.5 max-[699px]:gap-2 min-[700px]:grid-cols-3 min-[700px]:gap-3">
        {summaryCards.map((card) => (
          <div
            key={card.title}
            className="rounded-xl border border-border-default bg-surface-subtle p-3 max-[699px]:p-2.5 sm:p-4"
          >
            <div className="flex items-start gap-2 max-[699px]:flex-col max-[699px]:gap-1.5">
              <span
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg max-[699px]:h-7 max-[699px]:w-7 ${card.iconClassName}`}
              >
                {card.icon}
              </span>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-xs font-medium leading-tight text-content-tertiary max-[699px]:text-[11px]">
                  {card.title}
                </p>
                <p className="mt-1 break-words text-base font-semibold leading-tight tracking-tight text-content-primary max-[699px]:mt-0.5 max-[699px]:text-sm sm:text-lg md:text-xl">
                  {card.value}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-border-default">
        <div className="border-b border-border-default p-4 max-[699px]:p-3">
          <div className="flex flex-col gap-1 min-[700px]:flex-row min-[700px]:items-end min-[700px]:justify-between">
            <div className="flex min-w-0 flex-wrap items-baseline gap-2">
              <h2 className="text-lg font-semibold text-content-primary max-[699px]:text-base">
                Sales Orders
              </h2>
              <span className="text-sm font-medium text-content-tertiary">
                ({sorted.length})
              </span>
            </div>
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
              placeholder="Invoice ID, type, payment status, amounts..."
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
          </div>
        </div>

        <div className="p-4 max-[699px]:p-3">
          <AdminTableFrame>
            <Table className="min-w-0 divide-y divide-border-default min-[700px]:min-w-300">
              <TableHeader>
                <TableRow className="text-left text-xs uppercase tracking-wider text-content-tertiary">
                  <TableCell
                    isHeader
                    className="hidden whitespace-nowrap px-3 py-3 min-[700px]:table-cell"
                  >
                    #
                  </TableCell>
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                    Invoice ID
                  </TableCell>
                  <TableCell
                    isHeader
                    className="hidden whitespace-nowrap px-3 py-3 min-[700px]:table-cell"
                  >
                    Invoice date
                  </TableCell>
                  <TableCell
                    isHeader
                    className="hidden whitespace-nowrap px-3 py-3 min-[700px]:table-cell"
                  >
                    Type
                  </TableCell>
                  <TableCell
                    isHeader
                    className="hidden whitespace-nowrap px-3 py-3 text-right min-[700px]:table-cell"
                  >
                    Total amount
                  </TableCell>
                  <TableCell
                    isHeader
                    className="hidden whitespace-nowrap px-3 py-3 text-right min-[700px]:table-cell"
                  >
                    Discount
                  </TableCell>
                  <TableCell
                    isHeader
                    className="hidden whitespace-nowrap px-3 py-3 text-right min-[700px]:table-cell"
                  >
                    Net amount
                  </TableCell>
                  <TableCell
                    isHeader
                    className="hidden whitespace-nowrap px-3 py-3 min-[700px]:table-cell"
                  >
                    Payment status
                  </TableCell>
                  <TableCell
                    isHeader
                    className="whitespace-nowrap px-3 py-3 text-right"
                  >
                    Actions
                  </TableCell>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-border-subtle">
                {isLoading ? (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="px-3 py-8 text-sm text-content-tertiary"
                    >
                      {activeRole === 'cashier'
                        ? 'Loading current account orders...'
                        : 'Loading sales...'}
                    </TableCell>
                  </TableRow>
                ) : salesRows.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="px-3 py-8 text-sm text-content-tertiary"
                    >
                      {activeRole === 'cashier'
                        ? 'No current account orders found.'
                        : 'No sales found.'}
                    </TableCell>
                  </TableRow>
                ) : sorted.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="px-3 py-8 text-sm text-content-tertiary"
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
                        className="hover:bg-surface-subtle"
                      >
                        <TableCell className="hidden whitespace-nowrap px-3 py-3 text-sm text-content-secondary min-[700px]:table-cell">
                          {rowNum}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-sm font-medium text-brand-primary">
                          {formatInvoiceDisplay(
                            getField(row, ['invoiceId', 'id']),
                          )}
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap px-3 py-3 text-sm text-content-secondary min-[700px]:table-cell">
                          {formatDateTimeForDisplay(
                            getField(row, ['invoiceDate', 'createdAt'], ''),
                          )}
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap px-3 py-3 text-sm text-content-secondary min-[700px]:table-cell">
                          {formatSaleTypeLabel(
                            getField(row, ['type', 'saleType']),
                          )}
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap px-3 py-3 text-right text-sm text-content-primary min-[700px]:table-cell">
                          {formatMoney(row.totalAmount)}
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap px-3 py-3 text-right text-sm text-content-primary min-[700px]:table-cell">
                          {formatMoney(row.discount)}
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap px-3 py-3 text-right text-sm text-content-primary min-[700px]:table-cell">
                          {formatMoney(row.netAmount)}
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap px-3 py-3 text-sm text-content-secondary min-[700px]:table-cell">
                          <span className="inline-flex items-center rounded-lg border border-border-default bg-surface-subtle px-2.5 py-1.5 text-xs font-medium text-content-secondary">
                            {formatSalesSummaryPaymentStatusCell(row)}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5 max-[699px]:gap-1 min-[700px]:gap-2">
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
