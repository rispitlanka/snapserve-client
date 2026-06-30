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
import { listInventoryItems, type InventoryItem } from '@/lib/inventory';
import { openPrintWindow } from '@/lib/print/openPrintWindow';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import {
  fetchInventoryUsageReport,
  type InventoryUsageReportResponse,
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

const formatQuantity = (value: unknown, unit?: string) => {
  const formatted = toNumber(value).toLocaleString(undefined, {
    maximumFractionDigits: 2,
  });
  return unit && unit !== '—' ? `${formatted} ${unit}` : formatted;
};

export default function InventoryUsageReportClient() {
  const router = useRouter();
  const today = toDateInputValue(new Date());
  const monthStart = toDateInputValue(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const itemPickerRef = useRef<HTMLDivElement>(null);

  const [sessionReady, setSessionReady] = useState(false);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [report, setReport] = useState<InventoryUsageReportResponse | null>(
    null,
  );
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
        const searchable = [item.name, item.id, item.unit]
          .join(' ')
          .toLowerCase();
        return searchable.includes(query);
      })
      .slice(0, 20);
  }, [items, itemSearch]);

  const loadReport = useCallback(
    async (itemId: string, range: DateRangeFilter) => {
      const session = getAuthSession();
      if (!session) return;

      setIsLoadingReport(true);
      setError('');
      try {
        setReport(
          await fetchInventoryUsageReport(session.accessToken, {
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
            : 'Failed to load inventory usage report.',
        );
      } finally {
        setIsLoadingReport(false);
      }
    },
    [],
  );

  const applyFilters = async () => {
    if (!selectedItem?.id) {
      setFilterError('Please select an inventory item.');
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
    setPage(1);
    await loadReport(selectedItem.id, dateFilter);
  };

  const sortedRows = useMemo(() => {
    const rows = report?.usage ?? [];
    return [...rows]
      .filter((row) => toNumber(row.quantityUsed) !== 0)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [report?.usage]);

  const totalUsed = useMemo(
    () => sortedRows.reduce((sum, row) => sum + row.quantityUsed, 0),
    [sortedRows],
  );

  const paged = useClientPagedSlice(
    sortedRows,
    Math.min(
      Math.max(1, page),
      Math.max(1, Math.ceil(sortedRows.length / pageSize)),
    ),
    pageSize,
  );

  const itemDisplayName = report?.itemName || selectedItem?.name || 'Item';
  const itemUnit = report?.unit || selectedItem?.unit || '';

  const exportRows = useMemo(
    () =>
      sortedRows.map((row, index) => [
        String(index + 1),
        row.date,
        formatQuantity(row.quantityUsed, row.unit),
      ]),
    [sortedRows],
  );

  const exportHeaders = ['#', 'Date', 'Quantity Used'];

  const handleExportCsv = () => {
    if (!report || exportRows.length === 0) {
      toast.error('No data to export.');
      return;
    }
    downloadCsv(
      `inventory-usage-${itemDisplayName.replace(/\s+/g, '-').toLowerCase()}-${appliedDateFilter.startDate}-to-${appliedDateFilter.endDate}`,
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
      title: 'Inventory Usage Report',
      subtitle: `${itemDisplayName} · ${appliedDateFilter.startDate} to ${appliedDateFilter.endDate}`,
      columns: exportHeaders.map((header, index) => ({
        header,
        align: index === 2 ? 'right' : 'left',
      })),
      rows: exportRows,
      footerNote: `Total used: ${formatQuantity(totalUsed, itemUnit)} · Generated on ${new Date().toLocaleString()}`,
    });

    try {
      openPrintWindow(html, 'Inventory Usage Report');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to open print dialog.',
      );
    }
  };

  if (!sessionReady)
    return <AppLoader message="Loading inventory usage report..." />;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Inventory Usage Report
          </h1>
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
            <Label htmlFor="inventory-usage-item-search">Item</Label>
            <div onClick={() => setIsItemPickerOpen(true)}>
              <Input
                id="inventory-usage-item-search"
                type="text"
                value={selectedItem ? selectedItem.name : itemSearch}
                onChange={(event) => {
                  setSelectedItem(null);
                  setItemSearch(event.target.value);
                  setIsItemPickerOpen(true);
                }}
                placeholder="Search inventory items..."
                className="h-11!"
              />
            </div>
            {isItemPickerOpen && filteredItemOptions.length > 0 ? (
              <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900">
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
          Select an inventory item and date range, then click Apply to view
          daily usage.
        </div>
      ) : isLoadingReport ? (
        <AppLoader message="Loading inventory usage..." />
      ) : (
        <>
          <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/5">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Total used in range
            </p>
            <p className="mt-1 text-2xl font-semibold text-gray-900 dark:text-white/90">
              {formatQuantity(totalUsed, itemUnit)}
            </p>
            <p className="mt-1 text-sm font-medium text-gray-600 dark:text-gray-300">
              Item: {report.itemName}{' '}
              {report.itemSku ? `(SKU: ${report.itemSku})` : ''}
            </p>
          </div>

          <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
            <div className="border-b border-gray-200 p-4 dark:border-gray-800">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
                  Daily usage
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {sortedRows.length} day(s)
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
                        #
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
                        Quantity used
                      </TableCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {sortedRows.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={3}
                          className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                        >
                          No usage recorded for the selected item and date
                          range.
                        </TableCell>
                      </TableRow>
                    ) : (
                      paged.slice.map((row, idx) => {
                        const rowNum =
                          (paged.safePage - 1) * pageSize + idx + 1;
                        return (
                          <TableRow
                            key={`${row.date}-${idx}`}
                            className="hover:bg-gray-50/70 dark:hover:bg-white/5"
                          >
                            <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                              {rowNum}
                            </TableCell>
                            <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                              {row.date}
                            </TableCell>
                            <TableCell className="whitespace-nowrap px-3 py-3 text-right text-sm font-medium text-success-600 dark:text-success-400">
                              {formatQuantity(row.quantityUsed, row.unit)}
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
