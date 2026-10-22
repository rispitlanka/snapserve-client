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
import { downloadCsv } from '@/lib/export/csv';
import { buildReportPrintHtml } from '@/lib/export/reportPrint';
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { listInventoryItems, type InventoryItem } from '@/lib/inventory';
import { openPrintWindow } from '@/lib/print/openPrintWindow';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import {
  fetchPurchaseReport,
  type PurchaseReportResponse,
} from '@/lib/reports/api';
import { toDateInputValue } from '@/lib/sales/api';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';

type DateRangeFilter = {
  startDate: string;
  endDate: string;
};

const toNumber = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
};

const formatQuantity = (value: unknown) => {
  return toNumber(value).toLocaleString(undefined, {
    maximumFractionDigits: 2,
  });
};

const formatDateTimeForDisplay = (dateStr: string) => {
  try {
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? dateStr : d.toLocaleDateString();
  } catch {
    return dateStr;
  }
};

export default function PurchaseReportClient() {
  const router = useRouter();
  const today = toDateInputValue(new Date());
  const monthStart = toDateInputValue(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const itemPickerRef = useRef<HTMLDivElement>(null);

  const [sessionReady, setSessionReady] = useState(false);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [report, setReport] = useState<PurchaseReportResponse | null>(null);
  const [isLoadingItems, setIsLoadingItems] = useState(false);
  const [isLoadingReport, setIsLoadingReport] = useState(false);
  const [error, setError] = useState('');

  const [itemSearch, setItemSearch] = useState('');
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  const [isItemPickerOpen, setIsItemPickerOpen] = useState(false);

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
    const handleClickOutside = (event: MouseEvent) => {
      if (!itemPickerRef.current?.contains(event.target as Node)) {
        setIsItemPickerOpen(false);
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
      setIsLoadingItems(true);
      try {
        setItems(await listInventoryItems(session.accessToken));
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Failed to load inventory items.',
        );
      } finally {
        setIsLoadingItems(false);
      }
    };
    void init();
  }, [router]);

  const filteredItemOptions = useMemo(() => {
    const query = itemSearch.trim().toLowerCase();
    if (!query) return items.slice(0, 20);
    return items
      .filter((item) => {
        const searchable = [item.name, item.sku || item.id, item.unit]
          .join(' ')
          .toLowerCase();
        return searchable.includes(query);
      })
      .slice(0, 20);
  }, [items, itemSearch]);

  const loadReport = useCallback(
    async (itemId: string | undefined, range: DateRangeFilter) => {
      const session = getAuthSession();
      if (!session) return;

      setIsLoadingReport(true);
      setError('');
      try {
        setReport(
          await fetchPurchaseReport(session.accessToken, {
            itemId,
            startDate: range.startDate,
            endDate: range.endDate,
          }),
        );
      } catch (loadError) {
        setReport(null);
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Failed to load purchase report.',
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
    await loadReport(selectedItem?.id, dateFilter);
  };

  const sortedRows = useMemo(() => {
    const rows = report?.items ?? [];
    return [...rows]; // Already sorted by date ascending in backend
  }, [report?.items]);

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
        row.type === 'RETURN' ? `${row.itemName} (Return)` : row.itemName,
        formatDateTimeForDisplay(row.date),
        formatQuantity(row.unitPurchased),
        formatMoney(row.purchaseRate),
        formatMoney(row.total),
      ]),
    [sortedRows],
  );

  const exportHeaders = [
    '#',
    'Item Name',
    'Date',
    'Unit Purchased',
    'Purchase Rate',
    'Total',
  ];

  const handleExportCsv = () => {
    if (!report || exportRows.length === 0) {
      toast.error('No data to export.');
      return;
    }
    downloadCsv(
      `purchase-report-${appliedDateFilter.startDate}-to-${appliedDateFilter.endDate}`,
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
      title: 'Purchase Report',
      subtitle: `${appliedDateFilter.startDate} to ${appliedDateFilter.endDate}`,
      columns: exportHeaders.map((header, index) => ({
        header,
        align: index >= 3 ? 'right' : 'left',
      })),
      rows: exportRows,
      footerNote: `Overall Total: LKR ${formatMoney(report.overallTotalAmount)} · Cash Paid: LKR ${formatMoney(report.cashPaidAmount)} · Credit Settlement: LKR ${formatMoney(report.creditSettlementAmount)} · Generated on ${new Date().toLocaleString()}`,
    });

    try {
      openPrintWindow(html, 'Purchase Report');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to open print dialog.',
      );
    }
  };

  if (!sessionReady) return <AppLoader message="Loading purchase report..." />;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Purchase Report
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            View purchased inventory items and overall expenditure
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
          <div ref={itemPickerRef} className="relative">
            <Label htmlFor="purchase-item-search">Item (Optional)</Label>
            <div onClick={() => setIsItemPickerOpen(true)}>
              <Input
                id="purchase-item-search"
                type="text"
                value={selectedItem ? selectedItem.name : itemSearch}
                onChange={(event) => {
                  setSelectedItem(null);
                  setItemSearch(event.target.value);
                  setIsItemPickerOpen(true);
                }}
                placeholder="All items..."
                className="h-11!"
              />
            </div>
            {selectedItem && (
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="absolute right-3 top-[34px] text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              >
                ×
              </button>
            )}
            {isItemPickerOpen && filteredItemOptions.length > 0 ? (
              <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900">
                <li key="all">
                  <button
                    type="button"
                    className="flex w-full flex-col px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-white/5"
                    onClick={() => {
                      setSelectedItem(null);
                      setItemSearch('');
                      setIsItemPickerOpen(false);
                    }}
                  >
                    <span className="font-medium text-gray-800 dark:text-white/90">
                      All Items
                    </span>
                  </button>
                </li>
                {filteredItemOptions.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="flex w-full flex-col px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-white/5"
                      onClick={() => {
                        setSelectedItem(item);
                        setItemSearch('');
                        setIsItemPickerOpen(false);
                      }}
                    >
                      <span className="font-medium text-gray-800 dark:text-white/90">
                        {item.name}
                      </span>
                      <span className="text-xs text-gray-500 dark:text-gray-400">
                        {item.sku || 'No SKU'}
                        {item.unit ? ` · ${item.unit}` : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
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
        {isLoadingItems ? (
          <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
            Loading inventory items...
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
          Select a date range and optionally an item, then click Apply to view
          purchases.
        </div>
      ) : isLoadingReport ? (
        <AppLoader message="Loading purchase report..." />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/5">
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Overall Total Amount
              </p>
              <p className="mt-1 text-2xl font-semibold text-gray-900 dark:text-white/90">
                LKR {formatMoney(report.overallTotalAmount)}
              </p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/5">
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Cash Paid
              </p>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                Cash purchases and the settled part of credit purchases
              </p>
              <p className="mt-1 text-2xl font-semibold text-gray-900 dark:text-white/90">
                LKR {formatMoney(report.cashPaidAmount)}
              </p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/5">
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Credit Settlement
              </p>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                Amount still to be settled
              </p>
              <p className="mt-1 text-2xl font-semibold text-gray-900 dark:text-white/90">
                LKR {formatMoney(report.creditSettlementAmount)}
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
            <div className="border-b border-gray-200 p-4 dark:border-gray-800">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
                  Purchases
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {sortedRows.length} record(s)
                </p>
              </div>
            </div>

            <div className="p-4">
              <AdminTableFrame>
                <Table className="min-w-200 divide-y divide-gray-200 dark:divide-gray-700">
                  <TableHeader>
                    <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3"
                      >
                        Item Name
                      </TableCell>
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3"
                      >
                        Date
                      </TableCell>
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3 text-right"
                      >
                        Unit Purchased
                      </TableCell>
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3 text-right"
                      >
                        Purchase Rate
                      </TableCell>
                      <TableCell
                        isHeader
                        className="whitespace-nowrap px-3 py-3 text-right"
                      >
                        Total
                      </TableCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {sortedRows.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={5}
                          className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400 text-center"
                        >
                          No purchases recorded for the selected criteria.
                        </TableCell>
                      </TableRow>
                    ) : (
                      paged.slice.map((row, idx) => {
                        return (
                          <TableRow
                            key={`${row.itemName}-${row.date}-${idx}`}
                            className="hover:bg-gray-50/70 dark:hover:bg-white/5"
                          >
                            <TableCell className="whitespace-nowrap px-3 py-3 text-sm font-medium text-gray-800 dark:text-gray-100">
                              {row.itemName}
                              {row.type === 'RETURN' ? (
                                <span className="ml-2 rounded-md bg-warning-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warning-700 dark:bg-warning-500/10 dark:text-warning-400">
                                  Return
                                </span>
                              ) : null}
                            </TableCell>
                            <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                              {formatDateTimeForDisplay(row.date)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap px-3 py-3 text-right text-sm text-gray-600 dark:text-gray-300">
                              {formatQuantity(row.unitPurchased)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap px-3 py-3 text-right text-sm text-gray-600 dark:text-gray-300">
                              LKR {formatMoney(row.purchaseRate)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap px-3 py-3 text-right text-sm font-medium text-gray-900 dark:text-white/90">
                              LKR {formatMoney(row.total)}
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
