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
import Input from '@/components/form/input/InputField';
import Label from '@/components/form/Label';
import Button from '@/components/ui/button/Button';
import {
  DocsIcon,
  DollarLineIcon,
  EyeIcon,
  PendingIcon,
  ReceiptIcon,
  ShootingStarIcon,
} from '@/icons';
import { downloadCsv } from '@/lib/export/csv';
import { buildReportPrintHtml } from '@/lib/export/reportPrint';
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from '@/lib/auth';
import { listCustomers, type Customer } from '@/lib/customers';
import {
  formatDateTimeForDisplay,
  formatPaymentMethodCode,
  formatSaleTypeLabel,
} from '@/lib/format';
import { openPrintWindow } from '@/lib/print/openPrintWindow';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import {
  fetchCustomerSalesReport,
  type CustomerSalesReportResponse,
} from '@/lib/reports/api';
import { toDateInputValue } from '@/lib/sales/api';
import { formatSalesSummaryPaymentStatusCell } from '@/lib/sales/format';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';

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

const formatInvoiceDisplay = (rawInvoiceId: string): string => {
  if (!rawInvoiceId || rawInvoiceId === '—') return rawInvoiceId;
  const segments = rawInvoiceId
    .split(/[-_]+/)
    .map((segment) => segment.trim())
    .filter(Boolean);
  const targetSegment = segments[segments.length - 1] ?? rawInvoiceId;
  return targetSegment.length > 5 ? targetSegment.slice(-5) : targetSegment;
};

const formatPaymentMethods = (row: Record<string, unknown>): string => {
  const direct = getField(row, ['paymentMethod', 'payment_method'], '');
  if (direct !== '—') return formatPaymentMethodCode(direct);

  const payments = row.payments;
  if (!Array.isArray(payments)) return '—';

  const methods = payments
    .map((entry) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry))
        return '';
      return getField(
        entry as Record<string, unknown>,
        ['method', 'type', 'paymentMethod'],
        '',
      );
    })
    .filter((method) => method && method !== '—');

  return methods.length > 0
    ? [...new Set(methods)].map(formatPaymentMethodCode).join(', ')
    : '—';
};

const actionIconButtonClass =
  'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-300 text-gray-600 transition hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/10';

export default function CustomerSalesReportClient() {
  const router = useRouter();
  const today = toDateInputValue(new Date());
  const monthStart = toDateInputValue(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const customerPickerRef = useRef<HTMLDivElement>(null);

  const [sessionReady, setSessionReady] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [report, setReport] = useState<CustomerSalesReportResponse | null>(
    null,
  );
  const [isLoadingCustomers, setIsLoadingCustomers] = useState(false);
  const [isLoadingReport, setIsLoadingReport] = useState(false);
  const [error, setError] = useState('');

  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(
    null,
  );
  const [isCustomerPickerOpen, setIsCustomerPickerOpen] = useState(false);

  const [dateFilter, setDateFilter] = useState<DateRangeFilter>({
    startDate: monthStart,
    endDate: today,
  });
  const [appliedCustomerId, setAppliedCustomerId] = useState('');
  const [appliedDateFilter, setAppliedDateFilter] = useState<DateRangeFilter>({
    startDate: monthStart,
    endDate: today,
  });
  const [filterError, setFilterError] = useState('');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (!customerPickerRef.current?.contains(event.target as Node)) {
        setIsCustomerPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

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
      setIsLoadingCustomers(true);
      try {
        setCustomers(await listCustomers(session.accessToken));
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Failed to load customers.',
        );
      } finally {
        setIsLoadingCustomers(false);
      }
    };
    void init();
  }, [router]);

  const filteredCustomerOptions = useMemo(() => {
    const query = customerSearch.trim().toLowerCase();
    if (!query) return customers.slice(0, 20);
    return customers
      .filter((customer) => {
        const row = customer as Record<string, unknown>;
        const searchable = [
          getField(row, ['name', 'customerName']),
          getField(row, ['mobileNumber', 'phone', 'contactNumber', 'mobile']),
          getField(row, ['address', 'deliveryAddress']),
        ]
          .join(' ')
          .toLowerCase();
        return searchable.includes(query);
      })
      .slice(0, 20);
  }, [customers, customerSearch]);

  const loadReport = useCallback(
    async (customerId: string, range: DateRangeFilter) => {
      const session = getAuthSession();
      if (!session) return;

      setIsLoadingReport(true);
      setError('');
      try {
        const result = await fetchCustomerSalesReport(session.accessToken, {
          customerId,
          startDate: range.startDate,
          endDate: range.endDate,
        });
        setReport(result);
      } catch (loadError) {
        setReport(null);
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Failed to load customer sales report.',
        );
      } finally {
        setIsLoadingReport(false);
      }
    },
    [],
  );

  const applyFilters = async () => {
    if (!selectedCustomer?.id) {
      setFilterError('Please select a customer.');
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
    setAppliedCustomerId(selectedCustomer.id);
    setAppliedDateFilter({ ...dateFilter });
    setPage(1);
    await loadReport(selectedCustomer.id, dateFilter);
  };

  const sortedRows = useMemo(() => {
    const rows = report?.orders ?? [];
    return [...rows].sort((a, b) => {
      const aTs = Date.parse(
        getField(a, ['invoiceDate', 'createdAt', 'orderDate', 'date'], ''),
      );
      const bTs = Date.parse(
        getField(b, ['invoiceDate', 'createdAt', 'orderDate', 'date'], ''),
      );
      return (
        (Number.isFinite(bTs) ? bTs : 0) - (Number.isFinite(aTs) ? aTs : 0)
      );
    });
  }, [report?.orders]);

  const customerDisplayName =
    report?.customerName ||
    (selectedCustomer
      ? getField(
          selectedCustomer as Record<string, unknown>,
          ['name', 'customerName'],
          'Customer',
        )
      : 'Customer');

  const summaryCards = useMemo<CompactSummaryCard[]>(() => {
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
        value: formatMoney(report?.totalCashPayments),
        iconClassName:
          'bg-success-50 text-success-600 dark:bg-success-500/10 dark:text-success-400',
        icon: <ShootingStarIcon className="size-4" />,
      },
      {
        title: 'Card payment',
        value: formatMoney(report?.totalCardPayments),
        iconClassName:
          'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400',
        icon: <ReceiptIcon className="size-4" />,
      },
      {
        title: 'Bank transfer',
        value: formatMoney(report?.totalBankPayments),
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
  }, [report]);

  const paged = useClientPagedSlice(
    sortedRows,
    Math.min(
      Math.max(1, page),
      Math.max(1, Math.ceil(sortedRows.length / pageSize)),
    ),
    pageSize,
  );

  const selectedCustomerLabel = selectedCustomer
    ? getField(
        selectedCustomer as Record<string, unknown>,
        ['name', 'customerName'],
        'Customer',
      )
    : '';

  const exportRows = useMemo(
    () =>
      sortedRows.map((row, index) => [
        String(index + 1),
        getField(row, ['invoiceId', 'id']),
        formatDateTimeForDisplay(
          getField(row, ['invoiceDate', 'createdAt', 'orderDate', 'date'], ''),
        ),
        formatSaleTypeLabel(getField(row, ['saleType', 'type'])),
        formatMoney(row.netAmount ?? row.totalAmount),
        formatSalesSummaryPaymentStatusCell(row),
        formatPaymentMethods(row),
        getField(row, ['remarks']),
      ]),
    [sortedRows],
  );

  const exportHeaders = [
    '#',
    'Invoice ID',
    'Date',
    'Type',
    'Net Amount',
    'Payment Status',
    'Payment Method',
    'Remarks',
  ];

  const handleExportCsv = () => {
    if (!appliedCustomerId || exportRows.length === 0) {
      toast.error('No data to export.');
      return;
    }
    downloadCsv(
      `customer-sales-${customerDisplayName.replace(/\s+/g, '-').toLowerCase()}-${appliedDateFilter.startDate}-to-${appliedDateFilter.endDate}`,
      exportHeaders,
      exportRows,
    );
    toast.success('CSV exported.');
  };

  const handleExportPdf = () => {
    if (!appliedCustomerId || exportRows.length === 0) {
      toast.error('No data to export.');
      return;
    }

    const subtitleParts = [customerDisplayName];
    if (report?.customerMobile) subtitleParts.push(report.customerMobile);
    subtitleParts.push(
      `${appliedDateFilter.startDate} to ${appliedDateFilter.endDate}`,
    );

    const html = buildReportPrintHtml({
      title: 'Customer Sales Report',
      subtitle: subtitleParts.join(' · '),
      columns: exportHeaders.map((header, index) => ({
        header,
        align: index === 4 ? 'right' : 'left',
      })),
      rows: exportRows,
      footerNote: `Generated on ${new Date().toLocaleString()}`,
    });

    try {
      openPrintWindow(html, 'Customer Sales Report');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to open print dialog.',
      );
    }
  };

  if (!sessionReady)
    return <AppLoader message="Loading customer sales report..." />;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Customer Sales Report
          </h1>
          {report?.customerName ? (
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {report.customerName}
              {report.customerMobile ? ` · ${report.customerMobile}` : ''}
            </p>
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

      <div className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div ref={customerPickerRef} className="relative">
            <Label htmlFor="customer-sales-search">Customer</Label>
            <div onClick={() => setIsCustomerPickerOpen(true)}>
              <Input
                id="customer-sales-search"
                type="text"
                value={
                  selectedCustomer ? selectedCustomerLabel : customerSearch
                }
                onChange={(event) => {
                  setSelectedCustomer(null);
                  setCustomerSearch(event.target.value);
                  setIsCustomerPickerOpen(true);
                }}
                placeholder="Search by name, phone, or address..."
                className="h-11!"
              />
            </div>
            {isCustomerPickerOpen && filteredCustomerOptions.length > 0 ? (
              <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900">
                {filteredCustomerOptions.map((customer) => {
                  const row = customer as Record<string, unknown>;
                  const name = getField(
                    row,
                    ['name', 'customerName'],
                    'Customer',
                  );
                  const phone = getField(
                    row,
                    ['mobileNumber', 'phone', 'contactNumber', 'mobile'],
                    '',
                  );
                  return (
                    <li key={customer.id}>
                      <button
                        type="button"
                        className="flex w-full flex-col px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-white/5"
                        onClick={() => {
                          setSelectedCustomer(customer);
                          setCustomerSearch('');
                          setIsCustomerPickerOpen(false);
                        }}
                      >
                        <span className="font-medium text-gray-800 dark:text-white/90">
                          {name}
                        </span>
                        {phone !== '—' ? (
                          <span className="text-xs text-gray-500 dark:text-gray-400">
                            {phone}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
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
              disabled={isLoadingReport}
            >
              {isLoadingReport ? 'Loading...' : 'Apply'}
            </Button>
          </div>
        </div>
        {filterError ? (
          <p className="mt-3 text-sm text-error-600 dark:text-error-400">
            {filterError}
          </p>
        ) : null}
        {isLoadingCustomers ? (
          <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
            Loading customers...
          </p>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          {error}
        </div>
      ) : null}

      {!appliedCustomerId ? (
        <div className="rounded-xl border border-dashed border-gray-300 px-4 py-10 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
          Select a customer and date range, then click Apply to view purchases.
        </div>
      ) : isLoadingReport && !report ? (
        <AppLoader message="Loading customer purchases..." />
      ) : (
        <>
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
                  Purchases by {customerDisplayName}
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {isLoadingReport
                    ? 'Loading...'
                    : `${sortedRows.length} order(s)`}
                </p>
              </div>
            </div>

            <div className="p-4">
              <AdminTableFrame>
                <Table className="min-w-250 divide-y divide-gray-200 dark:divide-gray-700">
                  <TableHeader>
                    <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3"
                      >
                        #
                      </TableCell>
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3"
                      >
                        Invoice ID
                      </TableCell>
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3"
                      >
                        Date
                      </TableCell>
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3"
                      >
                        Type
                      </TableCell>
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3 text-right"
                      >
                        Net amount
                      </TableCell>
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3"
                      >
                        Payment status
                      </TableCell>
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3"
                      >
                        Payment method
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
                    {isLoadingReport ? (
                      <TableRow>
                        <TableCell
                          colSpan={8}
                          className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                        >
                          Loading customer purchases...
                        </TableCell>
                      </TableRow>
                    ) : sortedRows.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={8}
                          className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                        >
                          No orders found for the selected customer and date
                          range.
                        </TableCell>
                      </TableRow>
                    ) : (
                      paged.slice.map((row, idx) => {
                        const rowNum =
                          (paged.safePage - 1) * pageSize + idx + 1;
                        const detailsRouteId = getField(
                          row,
                          ['invoiceId', 'id'],
                          '',
                        );

                        return (
                          <TableRow
                            key={`${detailsRouteId || 'order'}-${idx}`}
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
                                getField(row, ['saleType', 'type']),
                              )}
                            </TableCell>
                            <TableCell className="whitespace-nowrap px-3 py-3 text-right text-sm text-gray-800 dark:text-gray-100">
                              {formatMoney(row.netAmount ?? row.totalAmount)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                              <span className="inline-flex items-center rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs font-medium text-gray-700 dark:border-gray-700 dark:bg-white/5 dark:text-gray-200">
                                {formatSalesSummaryPaymentStatusCell(row)}
                              </span>
                            </TableCell>
                            <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                              {formatPaymentMethods(row)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap px-3 py-3 text-right">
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

          {!isLoadingReport && sortedRows.length > 0 ? (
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
              disabled={isLoadingReport}
            />
          ) : null}
        </>
      )}
    </section>
  );
}
