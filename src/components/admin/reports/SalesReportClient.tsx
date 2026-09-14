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
import FlatpickrDateInput from '@/components/form/FlatpickrDateInput';
import Label from '@/components/form/Label';
import Button from '@/components/ui/button/Button';
import {
  DocsIcon,
  DollarLineIcon,
  PendingIcon,
  ReceiptIcon,
  ShootingStarIcon,
} from '@/icons';
import { downloadCsv } from '@/lib/export/csv';
import { buildReportPrintHtml } from '@/lib/export/reportPrint';
import {
  getAuthSession,
  listRegisters,
  ROLE_DASHBOARD_ROUTE,
  type Register,
} from '@/lib/auth';
import {
  formatDateTimeForDisplay,
  formatMoney,
  formatSaleTypeLabel,
} from '@/lib/format';
import { openPrintWindow } from '@/lib/print/openPrintWindow';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import { fetchSalesReport, type SalesReportResponse } from '@/lib/reports/api';
import {
  derivePaymentSummaryFromSalesRows,
  toDateInputValue,
} from '@/lib/sales/api';
import {
  formatPaymentStatusLabel,
  formatSaleStatusLabel,
  formatSalesSummaryPaymentStatusCell,
  saleRowHasPaymentMethod,
} from '@/lib/sales/format';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

const filterSelectClass =
  'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

const headerSortClass =
  'h-10 min-w-48 rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

type SalesReportSortOption =
  | 'recent'
  | 'type'
  | 'payment_complete'
  | 'credit_sale'
  | 'cash_credit'
  | 'cash'
  | 'card'
  | 'bank_transfer';

const PAYMENT_STATUS_SORT_OPTIONS = [
  { value: 'payment_complete', label: 'Payment Complete' },
  { value: 'credit_sale', label: 'Credit Sale' },
  { value: 'cash_credit', label: 'Cash + Credit' },
] as const satisfies ReadonlyArray<{
  value: SalesReportSortOption;
  label: string;
}>;

const PAYMENT_METHOD_SORT_OPTIONS = [
  { value: 'cash', label: 'Cash', method: 'cash' },
  { value: 'card', label: 'Card', method: 'card' },
  { value: 'bank_transfer', label: 'Bank Transfer', method: 'bank' },
] as const satisfies ReadonlyArray<{
  value: SalesReportSortOption;
  label: string;
  method: 'cash' | 'card' | 'bank';
}>;

const paymentStatusLabelForSort = (
  sortOption: SalesReportSortOption,
): string | null => {
  const match = PAYMENT_STATUS_SORT_OPTIONS.find(
    (option) => option.value === sortOption,
  );
  return match?.label ?? null;
};

const paymentMethodForSort = (
  sortOption: SalesReportSortOption,
): 'cash' | 'card' | 'bank' | null => {
  const match = PAYMENT_METHOD_SORT_OPTIONS.find(
    (option) => option.value === sortOption,
  );
  return match?.method ?? null;
};

type CompactSummaryCard = {
  title: string;
  value: string;
  iconClassName: string;
  icon: ReactNode;
};

type DateRangeFilter = {
  startDate: string;
  endDate: string;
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

const formatInvoiceDisplay = (rawInvoiceId: string): string => {
  if (!rawInvoiceId || rawInvoiceId === '—') return rawInvoiceId;
  const segments = rawInvoiceId
    .split(/[-_]+/)
    .map((segment) => segment.trim())
    .filter(Boolean);
  const targetSegment = segments[segments.length - 1] ?? rawInvoiceId;
  return targetSegment.length > 5 ? targetSegment.slice(-5) : targetSegment;
};

export default function SalesReportClient() {
  const router = useRouter();
  const today = toDateInputValue(new Date());
  const monthStart = toDateInputValue(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );

  const [sessionReady, setSessionReady] = useState(false);
  const [registers, setRegisters] = useState<Register[]>([]);
  const [report, setReport] = useState<SalesReportResponse | null>(null);
  const [paymentBreakdown, setPaymentBreakdown] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const [registerId, setRegisterId] = useState('');
  const [dateFilter, setDateFilter] = useState<DateRangeFilter>({
    startDate: monthStart,
    endDate: today,
  });
  const [appliedRegisterId, setAppliedRegisterId] = useState('');
  const [appliedDateFilter, setAppliedDateFilter] = useState<DateRangeFilter>({
    startDate: monthStart,
    endDate: today,
  });
  const [filterError, setFilterError] = useState('');

  const [sortOption, setSortOption] = useState<SalesReportSortOption>('recent');
  const [typeFilter, setTypeFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const loadReport = useCallback(
    async (accessToken: string, register: string, range: DateRangeFilter) => {
      setIsLoading(true);
      setError('');
      try {
        const result = await fetchSalesReport(accessToken, {
          registerId: register,
          startDate: range.startDate,
          endDate: range.endDate,
        });
        setReport(result);
        setPaymentBreakdown(
          derivePaymentSummaryFromSalesRows(result.sales, { scope: 'all' }),
        );
      } catch (loadError) {
        setReport(null);
        setPaymentBreakdown(null);
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Failed to load sales report.',
        );
      } finally {
        setIsLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    const init = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace('/signin');
        return;
      }
      if (session.user.role !== 'admin') {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }

      setSessionReady(true);
      setIsLoading(true);
      setError('');

      try {
        const registerRows = await listRegisters(
          session.accessToken,
          session.user.restaurantId,
        );
        setRegisters(registerRows);

        const initialRegister = registerRows[0]?.id ?? '';
        if (!initialRegister) {
          setFilterError(
            'No registers found. Add a register in Settings first.',
          );
          return;
        }

        setRegisterId(initialRegister);
        setAppliedRegisterId(initialRegister);
        await loadReport(session.accessToken, initialRegister, {
          startDate: monthStart,
          endDate: today,
        });
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Failed to load sales report.',
        );
        setIsLoading(false);
      }
    };
    void init();
  }, [router, loadReport, monthStart, today]);

  const saleTypeOptions = useMemo(() => {
    const types = new Set<string>();
    for (const row of report?.sales ?? []) {
      const type = getField(row, ['type', 'saleType'], '');
      if (type && type !== '—') types.add(type);
    }
    return [...types].sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' }),
    );
  }, [report?.sales]);

  const sortedRows = useMemo(() => {
    const rows = report?.sales ?? [];
    let filtered = rows;

    if (sortOption === 'type') {
      filtered = typeFilter
        ? rows.filter(
            (row) => getField(row, ['type', 'saleType']) === typeFilter,
          )
        : rows;
    } else {
      const paymentStatusLabel = paymentStatusLabelForSort(sortOption);
      if (paymentStatusLabel) {
        filtered = rows.filter(
          (row) => formatPaymentStatusLabel(row) === paymentStatusLabel,
        );
      } else {
        const paymentMethod = paymentMethodForSort(sortOption);
        if (paymentMethod) {
          filtered = rows.filter((row) =>
            saleRowHasPaymentMethod(row, paymentMethod),
          );
        }
      }
    }

    return [...filtered].sort((a, b) => {
      const aTs = Date.parse(getField(a, ['invoiceDate', 'createdAt'], ''));
      const bTs = Date.parse(getField(b, ['invoiceDate', 'createdAt'], ''));
      return (
        (Number.isFinite(bTs) ? bTs : 0) - (Number.isFinite(aTs) ? aTs : 0)
      );
    });
  }, [report?.sales, sortOption, typeFilter]);

  const summaryCards = useMemo<CompactSummaryCard[]>(() => {
    const breakdown = paymentBreakdown ?? {};
    const readBreakdown = (keys: string[]) => {
      for (const key of keys) {
        if (breakdown[key] !== undefined && breakdown[key] !== null) {
          return formatMoney(breakdown[key]);
        }
      }
      return formatMoney(0);
    };

    return [
      {
        title: 'Total orders',
        value: String(report?.totalOrders ?? 0),
        iconClassName:
          'bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400',
        icon: <ReceiptIcon className="size-4" />,
      },
      {
        title: 'Total sales',
        value: formatMoney(report?.totalSales),
        iconClassName:
          'bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400',
        icon: <DollarLineIcon className="size-4" />,
      },
      {
        title: 'Net sales',
        value: formatMoney(report?.netSales),
        iconClassName:
          'bg-success-50 text-success-600 dark:bg-success-500/10 dark:text-success-400',
        icon: <ShootingStarIcon className="size-4" />,
      },
      {
        title: 'Cash payment',
        value: readBreakdown(['cashPayment', 'cash_payment', 'cash']),
        iconClassName:
          'bg-success-50 text-success-600 dark:bg-success-500/10 dark:text-success-400',
        icon: <ShootingStarIcon className="size-4" />,
      },
      {
        title: 'Card payment',
        value: readBreakdown(['cardPayment', 'card_payment', 'card']),
        iconClassName:
          'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400',
        icon: <ReceiptIcon className="size-4" />,
      },
      {
        title: 'Bank transfer',
        value: readBreakdown(['bankTransfer', 'bank_transfer', 'bank']),
        iconClassName:
          'bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300',
        icon: <DocsIcon className="size-4" />,
      },
      {
        title: 'Credit sales',
        value: formatMoney(report?.creditSales),
        iconClassName:
          'bg-warning-50 text-warning-600 dark:bg-warning-500/10 dark:text-warning-400',
        icon: <PendingIcon className="size-4" />,
      },
      {
        title: 'Total refunds',
        value: formatMoney(report?.totalRefunds),
        iconClassName:
          'bg-error-50 text-error-600 dark:bg-error-500/10 dark:text-error-400',
        icon: <DocsIcon className="size-4" />,
      },
    ];
  }, [report, paymentBreakdown]);

  const paged = useClientPagedSlice(
    sortedRows,
    Math.min(
      Math.max(1, page),
      Math.max(1, Math.ceil(sortedRows.length / pageSize)),
    ),
    pageSize,
  );

  const applyFilters = async () => {
    if (!registerId.trim()) {
      setFilterError('Please select a register.');
      return;
    }
    if (!dateFilter.startDate || !dateFilter.endDate) {
      setFilterError('Start date and end date are required.');
      return;
    }
    if (dateFilter.startDate > dateFilter.endDate) {
      setFilterError('Start date must be on or before end date.');
      return;
    }

    setFilterError('');
    setAppliedDateFilter({ ...dateFilter });
    setAppliedRegisterId(registerId);
    setPage(1);

    const session = getAuthSession();
    if (!session) return;

    await loadReport(session.accessToken, registerId, dateFilter);
  };

  const exportRows = useMemo(
    () =>
      sortedRows.map((row, index) => [
        String(index + 1),
        getField(row, ['invoiceId', 'id']),
        formatDateTimeForDisplay(
          getField(row, ['invoiceDate', 'createdAt'], ''),
        ),
        formatSaleTypeLabel(getField(row, ['type', 'saleType'])),
        formatMoney(row.totalAmount),
        formatMoney(row.discount),
        formatMoney(row.netAmount),
        formatSalesSummaryPaymentStatusCell(row),
        formatPaymentStatusLabel(row),
        formatSaleStatusLabel(row),
      ]),
    [sortedRows],
  );

  const exportHeaders = [
    '#',
    'Invoice ID',
    'Invoice Date',
    'Type',
    'Total Amount',
    'Discount',
    'Net Amount',
    'Payment Status',
    'Payment Method',
    'Sale Status',
  ];

  const registerLabel =
    report?.registerName ||
    registers.find((r) => r.id === appliedRegisterId)?.name ||
    'Register';

  const handleExportCsv = () => {
    if (exportRows.length === 0) {
      toast.error('No data to export.');
      return;
    }
    downloadCsv(
      `sales-report-${registerLabel.replace(/\s+/g, '-').toLowerCase()}-${appliedDateFilter.startDate}-to-${appliedDateFilter.endDate}`,
      exportHeaders,
      exportRows,
    );
    toast.success('CSV exported.');
  };

  const handleExportPdf = () => {
    if (exportRows.length === 0) {
      toast.error('No data to export.');
      return;
    }

    const html = buildReportPrintHtml({
      title: 'Sales Report',
      subtitle: `${registerLabel} · ${appliedDateFilter.startDate} to ${appliedDateFilter.endDate}`,
      columns: exportHeaders.map((header, index) => ({
        header,
        align: index >= 4 && index <= 6 ? 'right' : 'left',
      })),
      rows: exportRows,
      footerNote: `Generated on ${new Date().toLocaleString()}`,
    });

    try {
      openPrintWindow(html, 'Sales Report');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to open print dialog.',
      );
    }
  };

  if (!sessionReady) return <AppLoader message="Loading sales report..." />;
  if (isLoading && !report)
    return <AppLoader message="Loading sales report..." />;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        <div className="min-w-0 shrink-0">
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Sales Report
          </h1>
          {report?.registerName ? (
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {report.registerName}
            </p>
          ) : null}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-3 lg:min-w-0 lg:flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-gray-400">
              Sort
            </span>
            <select
              id="sales-report-sort"
              value={sortOption}
              onChange={(event) => {
                setSortOption(event.target.value as SalesReportSortOption);
                setTypeFilter('');
                setPage(1);
              }}
              className={headerSortClass}
            >
              <option value="recent">Recent</option>
              <option value="type">Type</option>
              {PAYMENT_STATUS_SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
              {PAYMENT_METHOD_SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {sortOption === 'type' ? (
              <select
                id="sales-report-type-filter"
                value={typeFilter}
                onChange={(event) => {
                  setTypeFilter(event.target.value);
                  setPage(1);
                }}
                className={headerSortClass}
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
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleExportCsv}
              disabled={!report}
            >
              Export CSV
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleExportPdf}
              disabled={!report}
            >
              Export PDF
            </Button>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div>
            <Label htmlFor="sales-report-register">Register</Label>
            <select
              id="sales-report-register"
              value={registerId}
              onChange={(event) => setRegisterId(event.target.value)}
              className={filterSelectClass}
              disabled={registers.length === 0}
            >
              {registers.length === 0 ? (
                <option value="">No registers available</option>
              ) : (
                registers.map((register) => (
                  <option key={register.id} value={register.id}>
                    {register.name}
                  </option>
                ))
              )}
            </select>
          </div>
          <FlatpickrDateInput
            label="From date"
            value={dateFilter.startDate}
            onChange={(startDate) =>
              setDateFilter((prev) => ({ ...prev, startDate }))
            }
            maxDate={dateFilter.endDate || today}
          />
          <FlatpickrDateInput
            label="To date"
            value={dateFilter.endDate}
            onChange={(endDate) =>
              setDateFilter((prev) => ({ ...prev, endDate }))
            }
            minDate={dateFilter.startDate}
            maxDate={today}
          />
          <div className="flex items-end">
            <Button
              type="button"
              className="w-full"
              onClick={() => void applyFilters()}
              disabled={isLoading || registers.length === 0}
            >
              {isLoading ? 'Loading...' : 'Apply'}
            </Button>
          </div>
        </div>
        {filterError ? (
          <p className="mt-3 text-sm text-error-600 dark:text-error-400">
            {filterError}
          </p>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-8">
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
            <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              Sales Details
            </h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {isLoading ? 'Loading...' : `${sortedRows.length} order(s)`}
            </p>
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
                      colSpan={9}
                      className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                    >
                      Loading sales...
                    </TableCell>
                  </TableRow>
                ) : sortedRows.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                    >
                      No sales found for the selected register and date range.
                    </TableCell>
                  </TableRow>
                ) : (
                  paged.slice.map((row, idx) => {
                    const rowNum = (paged.safePage - 1) * pageSize + idx + 1;
                    const detailsRouteId = getField(
                      row,
                      ['invoiceId', 'saleOrderId', 'id'],
                      '',
                    );

                    return (
                      <TableRow
                        key={`${detailsRouteId || 'sale'}-${idx}`}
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
                        <TableCell className="whitespace-nowrap px-3 py-3 text-right">
                          <button
                            type="button"
                            disabled={!detailsRouteId}
                            onClick={() => {
                              if (detailsRouteId)
                                router.push(
                                  `/manage-sales/${encodeURIComponent(detailsRouteId)}`,
                                );
                            }}
                            className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                          >
                            View
                          </button>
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

      {!isLoading && sortedRows.length > 0 ? (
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
    </section>
  );
}
