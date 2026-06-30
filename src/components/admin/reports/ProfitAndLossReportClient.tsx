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
import FlatpickrDateInput from '@/components/form/FlatpickrDateInput';
import Button from '@/components/ui/button/Button';
import {
  DollarLineIcon,
  PendingIcon,
  ReceiptIcon,
  ShootingStarIcon,
  SupplierIcon,
} from '@/icons';
import { downloadCsv } from '@/lib/export/csv';
import { buildReportPrintHtml } from '@/lib/export/reportPrint';
import {
  getAuthSession,
  listSuppliers,
  ROLE_DASHBOARD_ROUTE,
} from '@/lib/auth';
import { openPrintWindow } from '@/lib/print/openPrintWindow';
import { buildPurchaseCreditSummaries, listPurchases } from '@/lib/purchases';
import {
  fetchProfitAndLossReport,
  type ProfitAndLossPurchaseCreditSummary,
  type ProfitAndLossReportResponse,
} from '@/lib/reports/api';
import { fetchDashboardSummary, toDateInputValue } from '@/lib/sales/api';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type DateRangeFilter = {
  startDate: string;
  endDate: string;
};

type SummaryRow = {
  label: string;
  value: number;
  iconClassName: string;
  icon: ReactNode;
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

const formatCurrency = (value: unknown) =>
  new Intl.NumberFormat('en-LK', {
    style: 'currency',
    currency: 'LKR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(toNumber(value));

const mapPurchaseCreditSummaries = (
  records: ReturnType<typeof buildPurchaseCreditSummaries>,
): ProfitAndLossPurchaseCreditSummary[] =>
  records.map((record) => ({
    id: record.id,
    supplierName: record.supplierName,
    amount: record.amount,
    date: record.dateLabel,
    referenceNo: record.referenceNo,
  }));

const enrichProfitAndLossReport = async (
  accessToken: string,
  range: DateRangeFilter,
  baseReport: ProfitAndLossReportResponse,
): Promise<ProfitAndLossReportResponse> => {
  const [dashboardStats, purchases, suppliers] = await Promise.all([
    fetchDashboardSummary(accessToken, range),
    listPurchases(accessToken),
    listSuppliers(accessToken),
  ]);

  const supplierNameById = Object.fromEntries(
    suppliers.map((supplier) => [supplier.id, supplier.name]),
  );

  const purchaseCreditSummaries =
    baseReport.purchaseCreditSummaries.length > 0
      ? baseReport.purchaseCreditSummaries
      : mapPurchaseCreditSummaries(
          buildPurchaseCreditSummaries(purchases, supplierNameById),
        );

  const creditFutureSettlement =
    baseReport.creditFutureSettlement > 0
      ? baseReport.creditFutureSettlement
      : (dashboardStats?.totalCreditFutureSettlement ?? 0);

  return {
    ...baseReport,
    creditFutureSettlement,
    purchaseCreditSummaries,
  };
};

export default function ProfitAndLossReportClient() {
  const router = useRouter();
  const today = toDateInputValue(new Date());
  const monthStart = toDateInputValue(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );

  const [sessionReady, setSessionReady] = useState(false);
  const [report, setReport] = useState<ProfitAndLossReportResponse | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const [dateFilter, setDateFilter] = useState<DateRangeFilter>({
    startDate: monthStart,
    endDate: today,
  });
  const [appliedDateFilter, setAppliedDateFilter] = useState<DateRangeFilter>({
    startDate: monthStart,
    endDate: today,
  });
  const [filterError, setFilterError] = useState('');

  const loadReport = useCallback(
    async (accessToken: string, range: DateRangeFilter) => {
      setIsLoading(true);
      setError('');
      try {
        const baseReport = await fetchProfitAndLossReport(accessToken, {
          startDate: range.startDate,
          endDate: range.endDate,
        });
        setReport(
          await enrichProfitAndLossReport(accessToken, range, baseReport),
        );
      } catch (loadError) {
        setReport(null);
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Failed to load profit and loss report.',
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
      const initialRange = { startDate: monthStart, endDate: today };
      await loadReport(session.accessToken, initialRange);
    };
    void init();
  }, [router, loadReport, monthStart, today]);

  const summaryRows = useMemo<SummaryRow[]>(() => {
    if (!report) return [];
    return [
      {
        label: 'Total Sales',
        value: report.totalSales,
        iconClassName:
          'bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400',
        icon: <DollarLineIcon className="size-4" />,
      },
      {
        label: 'Credit Settlement',
        value: report.creditSettlement,
        iconClassName:
          'bg-warning-50 text-warning-600 dark:bg-warning-500/10 dark:text-warning-400',
        icon: <PendingIcon className="size-4" />,
      },
      {
        label: 'Total Purchases',
        value: report.totalPurchases,
        iconClassName:
          'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400',
        icon: <SupplierIcon className="size-4" />,
      },
      {
        label: 'Total Expenses',
        value: report.totalExpenses,
        iconClassName:
          'bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300',
        icon: <ReceiptIcon className="size-4" />,
      },
      {
        label: 'Net Profit',
        value: report.netProfit,
        iconClassName:
          report.netProfit >= 0
            ? 'bg-success-50 text-success-600 dark:bg-success-500/10 dark:text-success-400'
            : 'bg-error-50 text-error-600 dark:bg-error-500/10 dark:text-error-400',
        icon: <ShootingStarIcon className="size-4" />,
      },
    ];
  }, [report]);

  const tableRows = useMemo(
    () => summaryRows.map((row) => [row.label, formatMoney(row.value)]),
    [summaryRows],
  );

  const purchaseCreditRows = useMemo(
    () =>
      (report?.purchaseCreditSummaries ?? []).map((row) => [
        row.supplierName,
        row.referenceNo ?? '—',
        row.date || '—',
        formatMoney(row.amount),
      ]),
    [report?.purchaseCreditSummaries],
  );

  const applyFilters = async () => {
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

    const session = getAuthSession();
    if (!session) return;
    await loadReport(session.accessToken, dateFilter);
  };

  const exportHeaders = ['Item', 'Amount'];

  const handleExportCsv = () => {
    if (!report || tableRows.length === 0) {
      toast.error('No data to export.');
      return;
    }

    const rows = [
      ...tableRows,
      [],
      ['Credit Future Settlement', formatMoney(report.creditFutureSettlement)],
      [],
      ['Purchase Credit Summary'],
      ['Supplier', 'Reference', 'Date', 'Outstanding'],
      ...purchaseCreditRows,
    ];

    downloadCsv(
      `profit-and-loss-${appliedDateFilter.startDate}-to-${appliedDateFilter.endDate}`,
      exportHeaders,
      rows,
    );
    toast.success('CSV exported.');
  };

  const handleExportPdf = () => {
    if (!report || tableRows.length === 0) {
      toast.error('No data to export.');
      return;
    }

    const sections = [
      {
        title: 'Summary',
        columns: [
          { header: 'Item', align: 'left' as const },
          { header: 'Amount', align: 'right' as const },
        ],
        rows: tableRows,
      },
      {
        title: 'Credit Future Settlement',
        columns: [
          { header: 'Description', align: 'left' as const },
          { header: 'Amount', align: 'right' as const },
        ],
        rows: [
          [
            'Outstanding credit expected to be settled',
            formatMoney(report.creditFutureSettlement),
          ],
        ],
      },
      {
        title: 'Purchase Credit Summary',
        columns: [
          { header: 'Supplier', align: 'left' as const },
          { header: 'Reference', align: 'left' as const },
          { header: 'Date', align: 'left' as const },
          { header: 'Outstanding', align: 'right' as const },
        ],
        rows:
          purchaseCreditRows.length > 0
            ? purchaseCreditRows
            : [['No pending purchase credits', '—', '—', '—']],
      },
    ];

    const html = buildReportPrintHtml({
      title: 'Profit & Loss Report',
      subtitle: `${appliedDateFilter.startDate} to ${appliedDateFilter.endDate}`,
      sections,
      footerNote: `Generated on ${new Date().toLocaleString()}`,
    });

    try {
      openPrintWindow(html, 'Profit & Loss Report');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to open print dialog.',
      );
    }
  };

  if (!sessionReady)
    return <AppLoader message="Loading profit and loss report..." />;
  if (isLoading && !report)
    return <AppLoader message="Loading profit and loss report..." />;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Profit & Loss
          </h1>
          {report ? (
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {appliedDateFilter.startDate} to {appliedDateFilter.endDate}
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
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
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
              disabled={isLoading}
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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {summaryRows.map((row) => (
          <div
            key={row.label}
            className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4 dark:border-gray-800 dark:bg-white/5"
          >
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:h-8 sm:w-8 ${row.iconClassName}`}
              >
                {row.icon}
              </span>
              <p className="line-clamp-2 text-[11px] font-medium leading-tight text-gray-600 sm:text-xs dark:text-gray-400">
                {row.label}
              </p>
            </div>
            <p
              className={`mt-2 break-words text-base font-semibold leading-tight tracking-tight sm:text-lg md:text-xl ${
                row.label === 'Net Profit' && row.value < 0
                  ? 'text-error-600 dark:text-error-400'
                  : row.label === 'Net Profit' && row.value >= 0
                    ? 'text-success-600 dark:text-success-400'
                    : 'text-gray-900 dark:text-white/90'
              }`}
            >
              {formatMoney(row.value)}
            </p>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
        <div className="border-b border-gray-200 p-4 dark:border-gray-800">
          <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Summary
          </h2>
        </div>
        <div className="p-4">
          <AdminTableFrame>
            <Table className="min-w-100 divide-y divide-gray-200 dark:divide-gray-700">
              <TableHeader>
                <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                    Item
                  </TableCell>
                  <TableCell
                    isHeader
                    className="whitespace-nowrap px-3 py-3 text-right"
                  >
                    Amount
                  </TableCell>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                {isLoading ? (
                  <TableRow>
                    <TableCell
                      colSpan={2}
                      className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                    >
                      Loading profit and loss...
                    </TableCell>
                  </TableRow>
                ) : summaryRows.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={2}
                      className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                    >
                      No data for the selected date range.
                    </TableCell>
                  </TableRow>
                ) : (
                  summaryRows.map((row) => (
                    <TableRow
                      key={row.label}
                      className="hover:bg-gray-50/70 dark:hover:bg-white/5"
                    >
                      <TableCell className="whitespace-nowrap px-3 py-3 text-sm font-medium text-gray-800 dark:text-gray-100">
                        {row.label}
                      </TableCell>
                      <TableCell
                        className={`whitespace-nowrap px-3 py-3 text-right text-sm font-semibold ${
                          row.label === 'Net Profit' && row.value < 0
                            ? 'text-error-600 dark:text-error-400'
                            : row.label === 'Net Profit' && row.value >= 0
                              ? 'text-success-600 dark:text-success-400'
                              : 'text-gray-800 dark:text-gray-100'
                        }`}
                      >
                        {formatMoney(row.value)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </AdminTableFrame>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
          <div className="border-b border-gray-200 p-4 dark:border-gray-800">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-gray-800 dark:text-white/90">
              <PendingIcon className="size-5 text-warning-600 dark:text-warning-400" />
              Credit Future Settlement
            </h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Outstanding credit expected to be settled in the future
            </p>
          </div>
          <div className="p-4">
            {isLoading ? (
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Loading credit future settlement...
              </p>
            ) : (
              <p className="text-2xl font-semibold text-brand-700 dark:text-brand-300">
                {formatCurrency(report?.creditFutureSettlement ?? 0)}
              </p>
            )}
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
          <div className="border-b border-gray-200 p-4 dark:border-gray-800">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-gray-800 dark:text-white/90">
              <SupplierIcon className="size-5 text-brand-600 dark:text-brand-400" />
              Purchase Credit Summary
            </h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Unsettled credit purchases with an outstanding balance
            </p>
          </div>
          <div className="p-4">
            <AdminTableFrame>
              <Table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                <TableHeader>
                  <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                      Supplier
                    </TableCell>
                    <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                      Reference
                    </TableCell>
                    <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                      Date
                    </TableCell>
                    <TableCell
                      isHeader
                      className="whitespace-nowrap px-3 py-3 text-right"
                    >
                      Outstanding
                    </TableCell>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {isLoading ? (
                    <TableRow>
                      <TableCell
                        colSpan={4}
                        className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                      >
                        Loading purchase credits...
                      </TableCell>
                    </TableRow>
                  ) : (report?.purchaseCreditSummaries.length ?? 0) === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={4}
                        className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                      >
                        No pending purchase credits.
                      </TableCell>
                    </TableRow>
                  ) : (
                    report?.purchaseCreditSummaries.map((row) => (
                      <TableRow
                        key={row.id}
                        className="hover:bg-gray-50/70 dark:hover:bg-white/5"
                      >
                        <TableCell className="px-3 py-3 text-sm font-medium text-gray-800 dark:text-gray-100">
                          {row.supplierName}
                        </TableCell>
                        <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {row.referenceNo ?? '—'}
                        </TableCell>
                        <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {row.date || '—'}
                        </TableCell>
                        <TableCell className="px-3 py-3 text-right text-sm font-semibold text-brand-700 dark:text-brand-300">
                          {formatCurrency(row.amount)}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </AdminTableFrame>
          </div>
        </div>
      </div>
    </section>
  );
}
