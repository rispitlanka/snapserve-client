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
import SearchableSelect from '@/components/form/SearchableSelect';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { downloadCsv } from '@/lib/export/csv';
import { buildReportPrintHtml } from '@/lib/export/reportPrint';
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import {
  DEFAULT_VARIANT_NAME,
  isDefaultVariantName,
} from '@/lib/menu/constants';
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

type DateRangeFilter = {
  startDate: string;
  endDate: string;
};

type CategoryOption = {
  id: string;
  name: string;
};

type DetailSortKey = 'date' | 'time' | 'invoice' | 'variant' | 'quantity';

/** One summary table/export row — split by variant when non-default sizes exist. */
type MenuSalesSummaryRow = {
  rowKey: string;
  menuItemId: string;
  menuItemName: string;
  categoryId: string;
  categoryName: string;
  variantName: string;
  variantLabel: string;
  quantitySold: number;
  sales: MenuSalesLine[];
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

const formatQuantity = (value: unknown) =>
  toNumber(value).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/** Total price = sum of (qty × unit price) across sale lines. */
const getSalesTotalPrice = (sales: MenuSalesLine[]): number =>
  sales.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);

const resolveVariantGroupKey = (variantName: string): string => {
  const trimmed = variantName.trim();
  if (!trimmed || trimmed === '—') return DEFAULT_VARIANT_NAME;
  if (isDefaultVariantName(trimmed)) return DEFAULT_VARIANT_NAME;
  return trimmed.toLowerCase();
};

const resolveVariantLabel = (variantName: string, groupKey: string): string => {
  if (groupKey === DEFAULT_VARIANT_NAME) return 'Default';
  const trimmed = variantName.trim();
  return trimmed && trimmed !== '—' ? trimmed : 'Default';
};

/**
 * Split a menu item into one row per variant when any non-default variant was sold.
 * Default-only items stay as a single row so the summary stays compact.
 */
const expandMenuItemToSummaryRows = (
  item: MenuSalesItem,
): MenuSalesSummaryRow[] => {
  const groups = new Map<string, { label: string; sales: MenuSalesLine[] }>();

  for (const sale of item.sales) {
    const groupKey = resolveVariantGroupKey(sale.variantName);
    const existing = groups.get(groupKey);
    if (!existing) {
      groups.set(groupKey, {
        label: resolveVariantLabel(sale.variantName, groupKey),
        sales: [sale],
      });
      continue;
    }
    existing.sales.push(sale);
  }

  if (groups.size === 0) {
    return [
      {
        rowKey: item.menuItemId,
        menuItemId: item.menuItemId,
        menuItemName: item.menuItemName,
        categoryId: item.categoryId,
        categoryName: item.categoryName,
        variantName: DEFAULT_VARIANT_NAME,
        variantLabel: '—',
        quantitySold: item.quantitySold,
        sales: [],
      },
    ];
  }

  const hasNonDefaultVariant = Array.from(groups.keys()).some(
    (key) => key !== DEFAULT_VARIANT_NAME,
  );

  if (!hasNonDefaultVariant) {
    const onlyGroup = groups.values().next().value!;
    const quantitySold =
      onlyGroup.sales.reduce((sum, line) => sum + line.quantity, 0) ||
      item.quantitySold;
    return [
      {
        rowKey: item.menuItemId,
        menuItemId: item.menuItemId,
        menuItemName: item.menuItemName,
        categoryId: item.categoryId,
        categoryName: item.categoryName,
        variantName: DEFAULT_VARIANT_NAME,
        variantLabel: '—',
        quantitySold,
        sales: onlyGroup.sales,
      },
    ];
  }

  return Array.from(groups.entries())
    .sort((a, b) => a[1].label.localeCompare(b[1].label))
    .map(([groupKey, group]) => ({
      rowKey: `${item.menuItemId}::${groupKey}`,
      menuItemId: item.menuItemId,
      menuItemName: item.menuItemName,
      categoryId: item.categoryId,
      categoryName: item.categoryName,
      variantName: groupKey,
      variantLabel: group.label,
      quantitySold: group.sales.reduce((sum, line) => sum + line.quantity, 0),
      sales: group.sales,
    }));
};

const splitInvoiceDate = (raw: string): { date: string; time: string } => {
  if (!raw.trim()) return { date: '—', time: '—' };
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return { date: raw, time: '—' };
  const date = parsed.toISOString().slice(0, 10);
  const time = parsed.toTimeString().slice(0, 8);
  return { date, time };
};

const normalizeCategoryOptions = (raw: unknown[]): CategoryOption[] =>
  raw
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null && !Array.isArray(item),
    )
    .map((row) => {
      const id = getField(row, ['id', 'categoryId'], '');
      if (!id || id === '—') return null;
      const name = getField(row, ['name', 'categoryName'], 'Category');
      return { id, name };
    })
    .filter((option): option is CategoryOption => option !== null);

const mergeMenuSalesReports = (
  reports: MenuSalesReportResponse[],
  range: DateRangeFilter,
): MenuSalesReportResponse => {
  const mergedItems = new Map<string, MenuSalesItem>();

  for (const report of reports) {
    for (const item of report.items) {
      const existing = mergedItems.get(item.menuItemId);
      if (!existing) {
        mergedItems.set(item.menuItemId, item);
        continue;
      }
      mergedItems.set(item.menuItemId, {
        ...existing,
        quantitySold: existing.quantitySold + item.quantitySold,
        sales: [...existing.sales, ...item.sales],
      });
    }
  }

  return {
    categoryId: '',
    categoryName: 'All Categories',
    startDate: range.startDate,
    endDate: range.endDate,
    items: Array.from(mergedItems.values()),
  };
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
  const [itemSearchQuery, setItemSearchQuery] = useState('');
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

  const isAllCategories = !categoryId.trim();

  const [viewingItem, setViewingItem] = useState<MenuSalesSummaryRow | null>(
    null,
  );
  const [detailSortKey, setDetailSortKey] = useState<DetailSortKey>('date');
  const [detailSortDir, setDetailSortDir] = useState<'asc' | 'desc'>('desc');

  const loadReport = useCallback(
    async (accessToken: string, category: string, range: DateRangeFilter) => {
      const normalizedCategoryId = category.trim();
      if (!normalizedCategoryId) {
        throw new Error('Menu category is required.');
      }

      setIsLoading(true);
      setError('');
      try {
        setReport(
          await fetchMenuSalesReport(accessToken, {
            categoryId: normalizedCategoryId,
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

  const loadAllCategoriesReport = useCallback(
    async (
      accessToken: string,
      categoryOptions: CategoryOption[],
      range: DateRangeFilter,
    ) => {
      if (categoryOptions.length === 0) {
        throw new Error('No menu categories found.');
      }

      setIsLoading(true);
      setError('');
      try {
        const reports = await Promise.all(
          categoryOptions.map((category) =>
            fetchMenuSalesReport(accessToken, {
              categoryId: category.id,
              startDate: range.startDate,
              endDate: range.endDate,
            }),
          ),
        );
        setReport(mergeMenuSalesReports(reports, range));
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
        const options = normalizeCategoryOptions(rows);
        setCategories(options);

        const initialRange = { startDate: today, endDate: today };
        setCategoryId('');
        setAppliedDateFilter(initialRange);

        if (options.length === 0) {
          setFilterError('No menu categories found. Add a category first.');
          setIsLoading(false);
        } else {
          await loadAllCategoriesReport(
            session.accessToken,
            options,
            initialRange,
          );
        }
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
  }, [router, loadAllCategoriesReport, today]);

  const categorySelectOptions = useMemo(
    () => [
      { value: '', label: 'All Categories' },
      ...categories.map((category) => ({
        value: category.id,
        label: category.name,
      })),
    ],
    [categories],
  );

  const sortedItems = useMemo(() => {
    const rows = report?.items ?? [];
    const query = isAllCategories ? itemSearchQuery.trim().toLowerCase() : '';
    const filtered = !query
      ? rows
      : rows.filter((item) => item.menuItemName.toLowerCase().includes(query));

    const expanded = filtered.flatMap((item) =>
      expandMenuItemToSummaryRows(item),
    );

    return expanded.sort((a, b) => {
      const categoryCompare = a.categoryName.localeCompare(b.categoryName);
      if (categoryCompare !== 0) return categoryCompare;
      const nameCompare = a.menuItemName.localeCompare(b.menuItemName);
      if (nameCompare !== 0) return nameCompare;
      return a.variantLabel.localeCompare(b.variantLabel);
    });
  }, [report?.items, isAllCategories, itemSearchQuery]);

  const paged = useClientPagedSlice(
    sortedItems,
    Math.min(
      Math.max(1, page),
      Math.max(1, Math.ceil(sortedItems.length / pageSize)),
    ),
    pageSize,
  );

  const totalQuantityOrdered = useMemo(
    () => sortedItems.reduce((sum, item) => sum + item.quantitySold, 0),
    [sortedItems],
  );

  const totalPrice = useMemo(
    () =>
      sortedItems.reduce(
        (sum, item) => sum + getSalesTotalPrice(item.sales),
        0,
      ),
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

    if (!categoryId.trim()) {
      await loadAllCategoriesReport(session.accessToken, categories, range);
      return;
    }

    await loadReport(session.accessToken, categoryId, range);
  };

  const exportSummaryRows = useMemo(
    () =>
      sortedItems.map((item, index) => [
        String(index + 1),
        item.menuItemName,
        item.variantLabel,
        item.categoryName || report?.categoryName || '—',
        String(item.quantitySold),
        formatMoney(getSalesTotalPrice(item.sales)),
      ]),
    [sortedItems, report?.categoryName],
  );

  const exportSummaryHeaders = [
    '#',
    'Menu Item',
    'Variant',
    'Category',
    'Quantity Ordered',
    'Total Price',
  ];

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
        align: index >= 4 ? 'right' : 'left',
      })),
      rows: exportSummaryRows,
      footerNote: `${totalQuantityOrdered} total ordered · ${formatMoney(totalPrice)} total price · Generated on ${new Date().toLocaleString()}`,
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
          {report?.categoryName &&
          (categoryId.trim() || report.categoryName === 'All Categories') ? (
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
            <SearchableSelect
              id="menu-sales-category"
              options={categorySelectOptions}
              value={categoryId}
              onChange={(value) => {
                setCategoryId(value);
                if (value.trim()) {
                  setItemSearchQuery('');
                }
                setPage(1);
              }}
              placeholder="All Categories"
              searchPlaceholder="Search categories..."
              emptyMessage="No categories found."
              disabled={isLoading || categories.length === 0}
            />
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
        {isAllCategories ? (
          <div className="mt-4 max-w-md">
            <Label htmlFor="menu-sales-item-search">Search item</Label>
            <Input
              id="menu-sales-item-search"
              type="text"
              value={itemSearchQuery}
              onChange={(event) => {
                setItemSearchQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Search by item name (e.g. mutton)…"
              className="h-11!"
            />
          </div>
        ) : null}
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
              Menu Items
            </h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {isLoading
                ? 'Loading...'
                : `${sortedItems.length} item(s) · ${totalQuantityOrdered} total ordered · ${formatMoney(totalPrice)} total price`}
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
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                    Menu item
                  </TableCell>
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                    Variant
                  </TableCell>
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                    Category
                  </TableCell>
                  <TableCell
                    isHeader
                    className="whitespace-nowrap px-3 py-3 text-right"
                  >
                    Qty ordered
                  </TableCell>
                  <TableCell
                    isHeader
                    className="whitespace-nowrap px-3 py-3 text-right"
                  >
                    Total price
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
                      colSpan={7}
                      className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                    >
                      Loading product summary...
                    </TableCell>
                  </TableRow>
                ) : sortedItems.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                    >
                      {itemSearchQuery.trim() && isAllCategories
                        ? 'No items match your search.'
                        : categoryId.trim()
                          ? 'No ordered items found for the selected category and date range.'
                          : 'No ordered items found for the selected date range.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  paged.slice.map((item, idx) => {
                    const rowNum = (paged.safePage - 1) * pageSize + idx + 1;
                    return (
                      <TableRow
                        key={item.rowKey}
                        className="hover:bg-gray-50/70 dark:hover:bg-white/5"
                      >
                        <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {rowNum}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-sm font-medium text-gray-800 dark:text-gray-100">
                          {item.menuItemName}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {item.variantLabel}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {item.categoryName || report?.categoryName || '—'}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-right text-sm font-medium text-success-600 dark:text-success-400">
                          {formatQuantity(item.quantitySold)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-right text-sm font-medium text-gray-800 dark:text-gray-100">
                          {formatMoney(getSalesTotalPrice(item.sales))}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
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
              {viewingItem.variantName !== DEFAULT_VARIANT_NAME
                ? ` · ${viewingItem.variantLabel}`
                : ''}
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Order lines · {appliedDateFilter.startDate} to{' '}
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
                          No order lines for this item.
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
