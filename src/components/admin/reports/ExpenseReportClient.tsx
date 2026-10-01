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
import { downloadCsv } from '@/lib/export/csv';
import { buildReportPrintHtml } from '@/lib/export/reportPrint';
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from '@/lib/auth';
import { listExpenseCategories } from '@/lib/expenses';
import { formatMoney } from '@/lib/format';
import { formatPaymentMethodCode } from '@/lib/format/displayLabel';
import { openPrintWindow } from '@/lib/print/openPrintWindow';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import {
  fetchExpenseReport,
  type ExpenseReportResponse,
} from '@/lib/reports/api';
import { toDateInputValue } from '@/lib/sales/api';
import type { ExpenseCategory } from '@/types/expenses.types';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type DateRangeFilter = {
  startDate: string;
  endDate: string;
};

const formatDateForDisplay = (dateStr: string) => {
  try {
    const date = new Date(dateStr);
    return Number.isNaN(date.getTime()) ? dateStr : date.toLocaleDateString();
  } catch {
    return dateStr;
  }
};

const displayText = (value: string) => value.trim() || '—';

export default function ExpenseReportClient() {
  const router = useRouter();
  const today = toDateInputValue(new Date());
  const monthStart = toDateInputValue(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );

  const [sessionReady, setSessionReady] = useState(false);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [report, setReport] = useState<ExpenseReportResponse | null>(null);
  const [isLoadingCategories, setIsLoadingCategories] = useState(false);
  const [isLoadingReport, setIsLoadingReport] = useState(false);
  const [error, setError] = useState('');

  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [dateFilter, setDateFilter] = useState<DateRangeFilter>({
    startDate: monthStart,
    endDate: today,
  });
  const [appliedDateFilter, setAppliedDateFilter] = useState<DateRangeFilter>({
    startDate: monthStart,
    endDate: today,
  });
  const [filterError, setFilterError] = useState('');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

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
      setIsLoadingCategories(true);
      try {
        setCategories(await listExpenseCategories(session.accessToken));
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Failed to load expense categories.',
        );
      } finally {
        setIsLoadingCategories(false);
      }
    };
    void init();
  }, [router]);

  const loadReport = useCallback(
    async (categoryId: string, range: DateRangeFilter) => {
      const session = getAuthSession();
      if (!session) return;

      setIsLoadingReport(true);
      setError('');
      try {
        setReport(
          await fetchExpenseReport(session.accessToken, {
            categoryId: categoryId || undefined,
            startDate: range.startDate,
            endDate: range.endDate,
          }),
        );
      } catch (loadError) {
        setReport(null);
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Failed to load expense report.',
        );
      } finally {
        setIsLoadingReport(false);
      }
    },
    [],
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
    setPage(1);
    await loadReport(selectedCategoryId, dateFilter);
  };

  const sortedRows = useMemo(() => report?.items ?? [], [report?.items]);
  const paged = useClientPagedSlice(
    sortedRows,
    Math.min(
      Math.max(1, page),
      Math.max(1, Math.ceil(sortedRows.length / pageSize)),
    ),
    pageSize,
  );

  const exportRows = useMemo(
    () =>
      sortedRows.map((row, index) => [
        String(index + 1),
        formatDateForDisplay(row.date),
        row.categoryName,
        displayText(row.payeeName),
        displayText(row.refNo),
        displayText(row.description),
        formatPaymentMethodCode(row.paymentMethod),
        formatMoney(row.amount),
      ]),
    [sortedRows],
  );

  const exportHeaders = [
    '#',
    'Date',
    'Category',
    'Payee',
    'Reference',
    'Description',
    'Payment Method',
    'Amount',
  ];

  const handleExportCsv = () => {
    if (!report || exportRows.length === 0) {
      toast.error('No data to export.');
      return;
    }
    downloadCsv(
      `expense-report-${appliedDateFilter.startDate}-to-${appliedDateFilter.endDate}`,
      exportHeaders,
      exportRows,
    );
    toast.success('CSV exported.');
  };

  const handleExportPdf = () => {
    if (!report || exportRows.length === 0) {
      toast.error('No data to export.');
      return;
    }

    const html = buildReportPrintHtml({
      title: 'Expense Report',
      subtitle: `${appliedDateFilter.startDate} to ${appliedDateFilter.endDate}`,
      columns: exportHeaders.map((header, index) => ({
        header,
        align: index === exportHeaders.length - 1 ? 'right' : 'left',
      })),
      rows: exportRows,
      footerNote: `Overall Total Amount: LKR ${formatMoney(report.overallTotalAmount)} · Generated on ${new Date().toLocaleString()}`,
    });

    try {
      openPrintWindow(html, 'Expense Report');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to open print dialog.',
      );
    }
  };

  if (!sessionReady) return <AppLoader message="Loading expense report..." />;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Expense Report
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            View expenses and overall expenditure
          </p>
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
          <div>
            <Label htmlFor="expense-category">Category (Optional)</Label>
            <select
              id="expense-category"
              value={selectedCategoryId}
              onChange={(event) => setSelectedCategoryId(event.target.value)}
              className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-800 outline-none focus:border-brand-300 dark:border-gray-700 dark:text-white/90"
            >
              <option value="">All categories</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>
          <FlatpickrDateInput
            label="Start date"
            value={dateFilter.startDate}
            onChange={(startDate) =>
              setDateFilter((prev) => ({ ...prev, startDate }))
            }
            maxDate={dateFilter.endDate || today}
          />
          <FlatpickrDateInput
            label="End date"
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
        {isLoadingCategories ? (
          <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
            Loading categories...
          </p>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          {error}
        </div>
      ) : null}

      {!report ? (
        <div className="rounded-xl border border-dashed border-gray-300 px-4 py-10 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
          Select a date range and optionally a category, then click Apply to
          view expenses.
        </div>
      ) : isLoadingReport ? (
        <AppLoader message="Loading expense report..." />
      ) : (
        <>
          <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/5">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Overall Total Amount
            </p>
            <p className="mt-1 text-2xl font-semibold text-gray-900 dark:text-white/90">
              LKR {formatMoney(report.overallTotalAmount)}
            </p>
          </div>

          <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
            <div className="border-b border-gray-200 p-4 dark:border-gray-800">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
                  Expenses
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {sortedRows.length} record(s)
                </p>
              </div>
            </div>

            <div className="p-4">
              <AdminTableFrame>
                <Table className="min-w-240 divide-y divide-gray-200 dark:divide-gray-700">
                  <TableHeader>
                    <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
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
                        Category
                      </TableCell>
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3"
                      >
                        Payee
                      </TableCell>
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3"
                      >
                        Reference
                      </TableCell>
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3"
                      >
                        Description
                      </TableCell>
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3"
                      >
                        Payment Method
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
                    {sortedRows.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={7}
                          className="px-3 py-8 text-center text-sm text-gray-500 dark:text-gray-400"
                        >
                          No expenses recorded for the selected criteria.
                        </TableCell>
                      </TableRow>
                    ) : (
                      paged.slice.map((row, index) => (
                        <TableRow
                          key={`${row.date}-${row.refNo}-${row.categoryId}-${index}`}
                          className="hover:bg-gray-50/70 dark:hover:bg-white/5"
                        >
                          <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                            {formatDateForDisplay(row.date)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap px-3 py-3 text-sm font-medium text-gray-800 dark:text-gray-100">
                            {row.categoryName}
                          </TableCell>
                          <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                            {displayText(row.payeeName)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                            {displayText(row.refNo)}
                          </TableCell>
                          <TableCell className="max-w-xs truncate px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                            {displayText(row.description)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                            {formatPaymentMethodCode(row.paymentMethod)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap px-3 py-3 text-right text-sm font-medium text-gray-900 dark:text-white/90">
                            LKR {formatMoney(row.amount)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </AdminTableFrame>
            </div>
          </div>

          {sortedRows.length > 0 ? (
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
