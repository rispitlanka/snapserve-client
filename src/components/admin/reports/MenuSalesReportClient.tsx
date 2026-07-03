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
import { Modal } from '@/components/ui/modal';
import { downloadCsv } from '@/lib/export/csv';
import { buildReportPrintHtml } from '@/lib/export/reportPrint';
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from '@/lib/auth';
import { listMenuCategories } from '@/lib/menu';
import { openPrintWindow } from '@/lib/print/openPrintWindow';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import {
  fetchMenuSalesReport,
  type MenuSalesItem,
  type MenuSalesLine,
  type MenuSalesReportResponse,
} from '@/lib/reports/api';
import { toDateInputValue } from '@/lib/sales/api';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

const filterSelectClass =
  'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

type DateRangeFilter = {
  startDate: string;
  endDate: string;
};

type CategoryOption = {
  id: string;
  name: string;
};

type DetailSortKey = 'date' | 'time' | 'invoice' | 'variant' | 'quantity';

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

const formatQuantity = (value: unknown) =>
  toNumber(value).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const splitInvoiceDate = (raw: string): { date: string; time: string } => {
  if (!raw.trim()) return { date: '—', time: '—' };
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return { date: raw, time: '—' };
  const date = parsed.toISOString().slice(0, 10);
  const time = parsed.toTimeString().slice(0, 8);
  return { date, time };
};

export default function MenuSalesReportClient() {
  const router = useRouter();
  const today = toDateInputValue(new Date());

  const [sessionReady, setSessionReady] = useState(false);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [report, setReport] = useState<MenuSalesReportResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const [categoryId, setCategoryId] = useState('');
  const [dateFilter, setDateFilter] = useState<DateRangeFilter>({
    startDate: today,
    endDate: today,
  });
  const [appliedDateFilter, setAppliedDateFilter] = useState<DateRangeFilter>({
    startDate: today,
    endDate: today,
  });
  const [filterError, setFilterError] = useState('');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [viewingItem, setViewingItem] = useState<MenuSalesItem | null>(null);
  const [detailSortKey, setDetailSortKey] = useState<DetailSortKey>('date');
  const [detailSortDir, setDetailSortDir] = useState<'asc' | 'desc'>('desc');

  const loadReport = useCallback(
    async (accessToken: string, category: string, range: DateRangeFilter) => {
      setIsLoading(true);
      setError('');
      try {
        setReport(
          await fetchMenuSalesReport(accessToken, {
            ...(category.trim() ? { categoryId: category } : {}),
            startDate: range.startDate,
            endDate: range.endDate,
          }),
        );
      } catch (loadError) {
        setReport(null);
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Failed to load product summary.',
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
        const rows = await listMenuCategories<Record<string, unknown>>(
          session.accessToken,
        );
        const options = rows
          .map((row, index) => ({
            id: getField(row, ['id', 'categoryId'], `category-${index}`),
            name: getField(row, ['name', 'categoryName'], 'Category'),
          }))
          .filter((row) => row.id && row.id !== '—');

        setCategories(options);

        const initialRange = { startDate: today, endDate: today };
        setCategoryId('');
        await loadReport(session.accessToken, '', initialRange);
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Failed to load product summary.',
        );
        setIsLoading(false);
      }
    };
    void init();
  }, [router, loadReport, today]);

  const isCategorySummary = !categoryId.trim();

  const sortedItems = useMemo(() => {
    const rows = report?.items ?? [];
    if (isCategorySummary) {
      return [...rows].sort((a, b) =>
        a.categoryName.localeCompare(b.categoryName),
      );
    }
    return [...rows].sort((a, b) =>
      a.menuItemName.localeCompare(b.menuItemName),
    );
  }, [report?.items, isCategorySummary]);

  const paged = useClientPagedSlice(
    sortedItems,
    Math.min(
      Math.max(1, page),
      Math.max(1, Math.ceil(sortedItems.length / pageSize)),
    ),
    pageSize,
  );

  const totalQuantitySold = useMemo(
    () => sortedItems.reduce((sum, item) => sum + item.quantitySold, 0),
    [sortedItems],
  );

  const detailRows = useMemo(() => {
    if (!viewingItem) return [];
    const rows = [...viewingItem.sales];

    rows.sort((a, b) => {
      let cmp = 0;
      const aDate = splitInvoiceDate(a.invoiceDate);
      const bDate = splitInvoiceDate(b.invoiceDate);

      if (detailSortKey === 'date') cmp = aDate.date.localeCompare(bDate.date);
      else if (detailSortKey === 'time')
        cmp = aDate.time.localeCompare(bDate.time);
      else if (detailSortKey === 'invoice')
        cmp = a.invoiceId.localeCompare(b.invoiceId);
      else if (detailSortKey === 'variant')
        cmp = a.variantName.localeCompare(b.variantName);
      else if (detailSortKey === 'quantity') cmp = a.quantity - b.quantity;

      return detailSortDir === 'asc' ? cmp : -cmp;
    });

    return rows;
  }, [viewingItem, detailSortKey, detailSortDir]);

  const detailTotalQuantity = useMemo(
    () => detailRows.reduce((sum, row) => sum + row.quantity, 0),
    [detailRows],
  );

  const toggleDetailSort = (key: DetailSortKey) => {
    if (detailSortKey === key) {
      setDetailSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setDetailSortKey(key);
    setDetailSortDir(key === 'date' ? 'desc' : 'asc');
  };

  const sortIndicator = (key: DetailSortKey) => {
    if (detailSortKey !== key) return '↕';
    return detailSortDir === 'asc' ? '↑' : '↓';
  };

  const applyFilters = async () => {
    const range = {
      startDate: dateFilter.startDate || today,
      endDate: dateFilter.endDate || today,
    };
    if (range.startDate > range.endDate) {
      setFilterError('Start date must be on or before end date.');
      return;
    }

    setFilterError('');
    setAppliedDateFilter(range);
    setPage(1);

    const session = getAuthSession();
    if (!session) return;
    await loadReport(session.accessToken, categoryId, range);
  };

  const drillIntoCategory = async (nextCategoryId: string) => {
    const range = {
      startDate: appliedDateFilter.startDate || today,
      endDate: appliedDateFilter.endDate || today,
    };

    setCategoryId(nextCategoryId);
    setDateFilter(range);
    setPage(1);
    setViewingItem(null);

    const session = getAuthSession();
    if (!session) return;
    await loadReport(session.accessToken, nextCategoryId, range);
  };

  const exportSummaryRows = useMemo(() => {
    if (isCategorySummary) {
      return sortedItems.map((item, index) => [
        String(index + 1),
        item.categoryName || '—',
        String(item.quantitySold),
      ]);
    }
    return sortedItems.map((item, index) => [
      String(index + 1),
      item.menuItemName,
      item.categoryName || report?.categoryName || '—',
      String(item.quantitySold),
    ]);
  }, [sortedItems, report?.categoryName, isCategorySummary]);

  const exportSummaryHeaders = isCategorySummary
    ? ['#', 'Category', 'Quantity Sold']
    : ['#', 'Menu Item', 'Category', 'Quantity Sold'];

  const handleExportCsv = () => {
    if (!report || exportSummaryRows.length === 0) {
      toast.error('No data to export.');
      return;
    }
    downloadCsv(
      `product-summary-${(report.categoryName || 'all-categories').replace(/\s+/g, '-').toLowerCase()}-${appliedDateFilter.startDate}-to-${appliedDateFilter.endDate}`,
      exportSummaryHeaders,
      exportSummaryRows,
    );
    toast.success('CSV exported.');
  };

  const handleExportPdf = () => {
    if (!report || exportSummaryRows.length === 0) {
      toast.error('No data to export.');
      return;
    }

    const html = buildReportPrintHtml({
      title: 'Product Summary Report',
      subtitle: `${report.categoryName} · ${appliedDateFilter.startDate} to ${appliedDateFilter.endDate}`,
      columns: exportSummaryHeaders.map((header, index) => ({
        header,
        align:
          index === exportSummaryHeaders.length - 1 ? 'right' : 'left',
      })),
      rows: exportSummaryRows,
      footerNote: `Total quantity sold: ${totalQuantitySold} · Generated on ${new Date().toLocaleString()}`,
    });

    try {
      openPrintWindow(html, 'Product Summary Report');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to open print dialog.',
      );
    }
  };

  if (!sessionReady) return <AppLoader message="Loading product summary..." />;
  if (isLoading && !report)
    return <AppLoader message="Loading product summary..." />;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Product Summary
          </h1>
          {report?.categoryName ? (
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {report.categoryName}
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
          <div>
            <Label htmlFor="menu-sales-category">Category</Label>
            <select
              id="menu-sales-category"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              className={filterSelectClass}
            >
              <option value="">All Categories</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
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

      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
        <div className="border-b border-gray-200 p-4 dark:border-gray-800">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              {isCategorySummary ? 'Categories' : 'Menu Items'}
            </h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {isLoading
                ? 'Loading...'
                : `${sortedItems.length} ${isCategorySummary ? 'category' : 'item'}(s) · ${totalQuantitySold} total sold`}
            </p>
          </div>
        </div>

        <div className="p-4">
          <AdminTableFrame>
            <Table className="min-w-200 divide-y divide-gray-200 dark:divide-gray-700">
              <TableHeader>
                <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                    #
                  </TableCell>
                  {isCategorySummary ? (
                    <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                      Category
                    </TableCell>
                  ) : (
                    <>
                      <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                        Menu item
                      </TableCell>
                      <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                        Category
                      </TableCell>
                    </>
                  )}
                  <TableCell
                    isHeader
                    className="whitespace-nowrap px-3 py-3 text-right"
                  >
                    Qty sold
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
                      colSpan={isCategorySummary ? 4 : 5}
                      className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                    >
                      Loading menu sales...
                    </TableCell>
                  </TableRow>
                ) : sortedItems.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={isCategorySummary ? 4 : 5}
                      className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                    >
                      {isCategorySummary
                        ? 'No sales found for the selected date range.'
                        : 'No sales found for the selected category and date range.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  paged.slice.map((item, idx) => {
                    const rowNum = (paged.safePage - 1) * pageSize + idx + 1;
                    return (
                      <TableRow
                        key={
                          isCategorySummary
                            ? `${item.categoryId}-${idx}`
                            : `${item.menuItemId}-${idx}`
                        }
                        className="hover:bg-gray-50/70 dark:hover:bg-white/5"
                      >
                        <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {rowNum}
                        </TableCell>
                        {isCategorySummary ? (
                          <TableCell className="whitespace-nowrap px-3 py-3 text-sm font-medium text-gray-800 dark:text-gray-100">
                            {item.categoryName || '—'}
                          </TableCell>
                        ) : (
                          <>
                            <TableCell className="whitespace-nowrap px-3 py-3 text-sm font-medium text-gray-800 dark:text-gray-100">
                              {item.menuItemName}
                            </TableCell>
                            <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                              {item.categoryName || report?.categoryName || '—'}
                            </TableCell>
                          </>
                        )}
                        <TableCell className="whitespace-nowrap px-3 py-3 text-right text-sm font-medium text-success-600 dark:text-success-400">
                          {formatQuantity(item.quantitySold)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              if (isCategorySummary) {
                                void drillIntoCategory(item.categoryId);
                                return;
                              }
                              setViewingItem(item);
                              setDetailSortKey('date');
                              setDetailSortDir('desc');
                            }}
                            className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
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

      {!isLoading && sortedItems.length > 0 ? (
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

      <Modal
        isOpen={Boolean(viewingItem)}
        onClose={() => setViewingItem(null)}
        className="max-w-4xl p-0"
      >
        {viewingItem ? (
          <div className="p-5 sm:p-6">
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              {viewingItem.menuItemName}
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Individual sales · {appliedDateFilter.startDate} to{' '}
              {appliedDateFilter.endDate}
            </p>

            <div className="mt-4 overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
              <AdminTableFrame>
                <Table className="min-w-200 divide-y divide-gray-200 dark:divide-gray-700">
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
                        <button
                          type="button"
                          className="inline-flex items-center gap-1"
                          onClick={() => toggleDetailSort('date')}
                        >
                          Date{' '}
                          <span className="text-[10px]">
                            {sortIndicator('date')}
                          </span>
                        </button>
                      </TableCell>
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3"
                      >
                        <button
                          type="button"
                          className="inline-flex items-center gap-1"
                          onClick={() => toggleDetailSort('time')}
                        >
                          Time{' '}
                          <span className="text-[10px]">
                            {sortIndicator('time')}
                          </span>
                        </button>
                      </TableCell>
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3"
                      >
                        <button
                          type="button"
                          className="inline-flex items-center gap-1"
                          onClick={() => toggleDetailSort('invoice')}
                        >
                          Bill No{' '}
                          <span className="text-[10px]">
                            {sortIndicator('invoice')}
                          </span>
                        </button>
                      </TableCell>
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3"
                      >
                        <button
                          type="button"
                          className="inline-flex items-center gap-1"
                          onClick={() => toggleDetailSort('variant')}
                        >
                          Variant{' '}
                          <span className="text-[10px]">
                            {sortIndicator('variant')}
                          </span>
                        </button>
                      </TableCell>
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3 text-right"
                      >
                        <button
                          type="button"
                          className="inline-flex items-center gap-1"
                          onClick={() => toggleDetailSort('quantity')}
                        >
                          Quantity{' '}
                          <span className="text-[10px]">
                            {sortIndicator('quantity')}
                          </span>
                        </button>
                      </TableCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {detailRows.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={6}
                          className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                        >
                          No sales lines for this item.
                        </TableCell>
                      </TableRow>
                    ) : (
                      detailRows.map((row: MenuSalesLine, index) => {
                        const { date, time } = splitInvoiceDate(
                          row.invoiceDate,
                        );
                        return (
                          <TableRow
                            key={`${row.orderId}-${index}`}
                            className="hover:bg-gray-50/70 dark:hover:bg-white/5"
                          >
                            <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                              {index + 1}
                            </TableCell>
                            <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                              {date}
                            </TableCell>
                            <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                              {time}
                            </TableCell>
                            <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-brand-600 dark:text-brand-400">
                              {row.invoiceId || '—'}
                            </TableCell>
                            <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                              {row.variantName || '—'}
                            </TableCell>
                            <TableCell className="whitespace-nowrap px-3 py-3 text-right text-sm font-medium text-success-600 dark:text-success-400">
                              {formatQuantity(row.quantity)}
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </AdminTableFrame>
              {detailRows.length > 0 ? (
                <div className="flex items-center justify-end gap-3 border-t border-gray-200 px-4 py-3 dark:border-gray-800">
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                    Total Quantity:
                  </span>
                  <span className="text-sm font-semibold text-success-600 dark:text-success-400">
                    {formatQuantity(detailTotalQuantity)}
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
