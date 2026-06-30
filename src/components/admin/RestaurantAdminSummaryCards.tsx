'use client';

import MetricCard from '@/components/common/MetricCard';
import FlatpickrDateInput from '@/components/form/FlatpickrDateInput';
import Button from '@/components/ui/button/Button';
import {
  AlertIcon,
  CalenderIcon,
  DollarLineIcon,
  ReceiptIcon,
  SupplierIcon,
  UserIcon,
} from '@/icons';
import {
  AUTH_API_BASE_URL,
  ROLE_DASHBOARD_ROUTE,
  getAuthSession,
  listSuppliers,
} from '@/lib/auth';
import { listExpenses } from '@/lib/expenses';
import { formatDateTimeForDisplay } from '@/lib/format';
import { getLowStockItems, listInventoryItems } from '@/lib/inventory';
import {
  getPurchaseOutstandingAmount,
  listPurchases,
  listPurchasesEligibleForCreditSettlement,
} from '@/lib/purchases';
import { fetchDashboardSummary, fetchTopSellingItems } from '@/lib/sales/api';
import { formatSalesSummaryPaymentStatusCell } from '@/lib/sales/format';
import type { ApexOptions } from 'apexcharts';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

const ReactApexChart = dynamic(() => import('react-apexcharts'), {
  ssr: false,
});

type RecentOrder = {
  invoiceId: string;
  customer: string;
  amount: number;
  paymentStatus: string;
  timeLabel: string;
};

type AdminSummary = {
  totalSalesLkr: number;
  totalExpensesLkr: number;
  totalPurchasesLkr: number;
  totalCreditFutureSettlementLkr: number;
  monthlyRevenueSeries: number[];
  monthlyRevenueLabels: string[];
  weeklyAverageSalesSeries: number[];
  weeklyAverageSalesLabels: string[];
  newCustomersInRange: number;
  newCustomersLast7Days: number;
  lowStockItems: Array<{
    id: string;
    name: string;
    stockQty: number;
    minStock: number;
  }>;
  purchaseCreditSummaries: Array<{
    id: string;
    supplierName: string;
    amount: number;
    dateLabel: string;
  }>;
  recentOrders: RecentOrder[];
  topSellingItems: Array<{
    rank: number;
    id: string;
    name: string;
    qty: number;
    revenue: number;
  }>;
};

type DateRangeFilter = {
  startDate: string;
  endDate: string;
};

const getList = (raw: unknown): Array<Record<string, unknown>> => {
  if (Array.isArray(raw)) return raw as Array<Record<string, unknown>>;
  if (!raw || typeof raw !== 'object') return [];
  const body = raw as Record<string, unknown>;
  const candidates = [body.data, body.items, body.results, body.orders];
  for (const candidate of candidates) {
    if (Array.isArray(candidate))
      return candidate as Array<Record<string, unknown>>;
  }
  return [];
};

const toNumber = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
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

const getDate = (value: unknown): Date | null => {
  if (typeof value !== 'string' || !value.trim()) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

const parseOrdersFromAny = (raw: unknown): Array<Record<string, unknown>> =>
  getList(raw);

/** Same net-total field priority as sales summary (`rowNetAmount`). */
const getOrderSalesAmount = (order: Record<string, unknown>): number =>
  toNumber(
    order.netAmount ??
      order.net_amount ??
      order.totalAmount ??
      order.total_amount ??
      order.total ??
      order.grandTotal ??
      order.netTotal ??
      order.amount,
  );

const isVoidOrCancelledOrder = (order: Record<string, unknown>): boolean => {
  const status = String(
    order.status ?? order.orderStatus ?? order.lifecycle ?? '',
  ).toLowerCase();
  const paymentStatus = String(
    order.paymentStatus ?? order.payment_status ?? '',
  ).toLowerCase();
  return (
    status.includes('void') ||
    status.includes('cancel') ||
    paymentStatus.includes('void') ||
    paymentStatus.includes('cancel')
  );
};

/** How many Mon–Sun calendar days fall inside the selected range (Mon = index 0). */
const countWeekdaysInRange = (rangeStart: Date, rangeEnd: Date): number[] => {
  const counts = new Array<number>(7).fill(0);
  const cursor = new Date(rangeStart);
  cursor.setHours(0, 0, 0, 0);
  const endDay = new Date(rangeEnd);
  endDay.setHours(0, 0, 0, 0);

  while (cursor.getTime() <= endDay.getTime()) {
    counts[(cursor.getDay() + 6) % 7] += 1;
    cursor.setDate(cursor.getDate() + 1);
  }

  return counts;
};

const toDateInputValue = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const toRangeLabel = (startDate: string, endDate: string) => {
  if (!startDate || !endDate) return 'Selected Range';
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()))
    return 'Selected Range';
  if (startDate === endDate) {
    return start.toLocaleDateString('en-LK', {
      day: '2-digit',
      month: 'short',
    });
  }

  return `${start.toLocaleDateString('en-LK', { day: '2-digit', month: 'short' })} - ${end.toLocaleDateString('en-LK', { day: '2-digit', month: 'short' })}`;
};

const fetchFirstWorkingJson = async (
  token: string,
  paths: string[],
): Promise<unknown | null> => {
  for (const path of paths) {
    try {
      const response = await fetch(`${AUTH_API_BASE_URL}${path}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        credentials: 'omit',
      });
      if (!response.ok) continue;
      return (await response.json()) as unknown;
    } catch {
      // Try next endpoint.
    }
  }
  return null;
};

export default function RestaurantAdminSummaryCards() {
  const router = useRouter();
  const defaultTopItemsLimit = 5;
  const today = new Date();
  const defaultEndDate = toDateInputValue(today);
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const defaultStartDate = toDateInputValue(monthStart);

  const [dateFilter, setDateFilter] = useState<DateRangeFilter>({
    startDate: defaultStartDate,
    endDate: defaultEndDate,
  });
  const [appliedDateFilter, setAppliedDateFilter] = useState<DateRangeFilter>({
    startDate: defaultStartDate,
    endDate: defaultEndDate,
  });
  const [topItemsLimitInput, setTopItemsLimitInput] = useState(
    String(defaultTopItemsLimit),
  );
  const [appliedTopItemsLimit, setAppliedTopItemsLimit] =
    useState(defaultTopItemsLimit);
  const [showCustomRangePicker, setShowCustomRangePicker] = useState(false);
  const [filterError, setFilterError] = useState('');
  const [summary, setSummary] = useState<AdminSummary>({
    totalSalesLkr: 0,
    totalExpensesLkr: 0,
    totalPurchasesLkr: 0,
    totalCreditFutureSettlementLkr: 0,
    monthlyRevenueSeries: [],
    monthlyRevenueLabels: [],
    weeklyAverageSalesSeries: [],
    weeklyAverageSalesLabels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    newCustomersInRange: 0,
    newCustomersLast7Days: 0,
    lowStockItems: [],
    purchaseCreditSummaries: [],
    recentOrders: [],
    topSellingItems: [],
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const loadSummary = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace('/signin');
        return;
      }

      if (session.user.role !== 'admin') {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }

      setIsLoading(true);
      setError('');

      try {
        const now = new Date();
        const weekStart = new Date(now);
        weekStart.setDate(weekStart.getDate() - 7);
        const rangeStart = new Date(`${appliedDateFilter.startDate}T00:00:00`);
        const rangeEnd = new Date(`${appliedDateFilter.endDate}T23:59:59.999`);

        const [
          dashboardStats,
          inventoryItems,
          purchases,
          suppliers,
          orderPayload,
        ] = await Promise.all([
          fetchDashboardSummary(session.accessToken, appliedDateFilter),
          listInventoryItems(session.accessToken),
          listPurchases(session.accessToken),
          listSuppliers(session.accessToken),
          fetchFirstWorkingJson(session.accessToken, [
            '/orders',
            '/orders?limit=500',
            '/reports/orders',
            '/reports/sales',
            '/sales/orders',
          ]),
        ]);

        const orders = parseOrdersFromAny(orderPayload);
        let rangeSalesLkr = dashboardStats?.totalSales ?? 0;
        let rangeExpensesLkr = dashboardStats?.totalExpenses ?? 0;
        let rangePurchasesLkr = dashboardStats?.totalPurchases ?? 0;
        let creditFutureSettlementLkr =
          dashboardStats?.totalCreditFutureSettlement ?? 0;

        const currentYear = new Date().getFullYear();
        const monthlyRevenueLabels = [
          'Jan',
          'Feb',
          'Mar',
          'Apr',
          'May',
          'Jun',
          'Jul',
          'Aug',
          'Sep',
          'Oct',
          'Nov',
          'Dec',
        ];
        const monthlyRevenueSeries = new Array<number>(12).fill(0);

        const weekdayTotals = new Array<number>(7).fill(0);
        const weekdayDayCounts = countWeekdaysInRange(rangeStart, rangeEnd);
        const uniqueCustomersInRange = new Set<string>();
        const uniqueCustomersWeekly = new Set<string>();
        const recentOrdersAccumulator: Array<{
          createdAt: Date;
          row: RecentOrder;
        }> = [];

        for (const order of orders) {
          if (isVoidOrCancelledOrder(order)) continue;

          const createdAt = getDate(
            order.createdAt ??
              order.created_at ??
              order.orderDate ??
              order.date,
          );
          const amount = getOrderSalesAmount(order);

          const inSelectedRange = Boolean(
            createdAt &&
            !Number.isNaN(rangeStart.getTime()) &&
            !Number.isNaN(rangeEnd.getTime()) &&
            createdAt.getTime() >= rangeStart.getTime() &&
            createdAt.getTime() <= rangeEnd.getTime(),
          );

          const customerName = String(
            order.customerName ??
              order.customer ??
              order.customer_name ??
              order.customerFullName ??
              order.customer_full_name ??
              order.userName ??
              order.name ??
              'Walk-in Customer',
          ).trim();
          const customerIdentity = String(
            order.customerId ??
              order.customer_id ??
              order.userId ??
              order.user_id ??
              customerName,
          ).trim();

          if (!dashboardStats && inSelectedRange && createdAt) {
            rangeSalesLkr += amount;
          }

          if (inSelectedRange && createdAt) {
            const monFirstDayIndex = (createdAt.getDay() + 6) % 7;
            weekdayTotals[monFirstDayIndex] += amount;

            if (customerIdentity) uniqueCustomersInRange.add(customerIdentity);
          }

          // Always keep monthly trend as full-year summary, independent of filter.
          if (createdAt && createdAt.getFullYear() === currentYear) {
            monthlyRevenueSeries[createdAt.getMonth()] += amount;
          }

          if (
            createdAt &&
            createdAt.getTime() >= weekStart.getTime() &&
            customerIdentity
          ) {
            uniqueCustomersWeekly.add(customerIdentity);
          }

          if (createdAt) {
            const invoiceId = getField(order, ['invoiceId', 'id'], '');
            const paymentStatus = formatSalesSummaryPaymentStatusCell(order);

            recentOrdersAccumulator.push({
              createdAt,
              row: {
                invoiceId: invoiceId || 'N/A',
                customer: customerName || 'Walk-in Customer',
                amount,
                paymentStatus: paymentStatus || '—',
                timeLabel: formatDateTimeForDisplay(createdAt),
              },
            });
          }
        }

        if (!dashboardStats) {
          const expenses = await listExpenses(session.accessToken);

          for (const expense of expenses) {
            const row = expense as Record<string, unknown>;
            const amount = toNumber(row.amount);
            const expenseDate = getDate(
              row.expenseDate ??
                row.expense_date ??
                row.createdAt ??
                row.created_at,
            );
            if (
              expenseDate &&
              expenseDate.getTime() >= rangeStart.getTime() &&
              expenseDate.getTime() <= rangeEnd.getTime()
            ) {
              rangeExpensesLkr += amount;
            }
          }

          for (const purchase of purchases) {
            const row = purchase as Record<string, unknown>;
            const subTotal = toNumber(
              row.subTotal ?? row.sub_total ?? row.total ?? row.amount,
            );
            const receiveDate = getDate(
              row.receiveDate ??
                row.receive_date ??
                row.createdAt ??
                row.created_at,
            );
            if (
              receiveDate &&
              receiveDate.getTime() >= rangeStart.getTime() &&
              receiveDate.getTime() <= rangeEnd.getTime()
            ) {
              rangePurchasesLkr += subTotal;
            }

            const outstanding = toNumber(
              row.outstanding ??
                row.outstandingAmount ??
                row.outstanding_amount ??
                row.remainingBalance ??
                row.remaining_balance ??
                row.dueAmount ??
                row.due_amount ??
                row.creditOutstanding ??
                row.credit_outstanding,
            );
            if (outstanding > 0) creditFutureSettlementLkr += outstanding;
          }
        }

        const weeklyAverageSalesSeries = weekdayTotals.map((total, index) =>
          weekdayDayCounts[index] > 0
            ? Math.round(total / weekdayDayCounts[index])
            : 0,
        );

        let topSellingItems: Array<{
          rank: number;
          id: string;
          name: string;
          qty: number;
          revenue: number;
        }> = [];
        try {
          const apiTopSellingItems = await fetchTopSellingItems(
            session.accessToken,
            {
              startDate: appliedDateFilter.startDate,
              endDate: appliedDateFilter.endDate,
              limit: appliedTopItemsLimit,
            },
          );

          topSellingItems = apiTopSellingItems.map((item, index) => ({
            rank: item.rank > 0 ? item.rank : index + 1,
            id: item.menuItemId,
            name: item.menuItemName || 'Unknown Item',
            qty: item.totalQuantitySold,
            revenue: item.totalRevenue,
          }));
        } catch {
          topSellingItems = inventoryItems
            .slice(0, appliedTopItemsLimit)
            .map((item, index) => ({
              rank: index + 1,
              id: item.id,
              name: item.name,
              qty: 0,
              revenue: 0,
            }));
        }

        const lowStockItems = getLowStockItems(inventoryItems, { limit: 10 });

        const supplierNameById = new Map<string, string>();
        for (const supplier of suppliers) {
          supplierNameById.set(supplier.id, supplier.name);
        }
        const purchaseCreditSummaries =
          listPurchasesEligibleForCreditSettlement(purchases)
            .map((purchase) => {
              const row = purchase as Record<string, unknown>;
              const amount = getPurchaseOutstandingAmount(row) ?? 0;
              const date =
                getDate(
                  row.receiveDate ??
                    row.receive_date ??
                    row.createdAt ??
                    row.created_at,
                ) ?? new Date(0);
              const supplierNameFromRow = String(
                row.supplierName ??
                  row.supplier_name ??
                  row.vendorName ??
                  row.vendor_name ??
                  '',
              ).trim();
              const supplierId = String(
                row.supplierId ?? row.supplier_id ?? '',
              ).trim();
              const supplierName =
                supplierNameFromRow ||
                supplierNameById.get(supplierId) ||
                'Unknown Supplier';
              return {
                id: String(
                  row.id ??
                    row.purchaseId ??
                    row.purchase_id ??
                    `${supplierName}-${date.getTime()}`,
                ),
                supplierName,
                amount,
                date,
              };
            })
            .sort((a, b) => b.date.getTime() - a.date.getTime())
            .slice(0, 5)
            .map((entry) => ({
              id: entry.id,
              supplierName: entry.supplierName,
              amount: entry.amount,
              dateLabel: formatDateTimeForDisplay(entry.date),
            }));

        const recentOrders = recentOrdersAccumulator
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, 8)
          .map((entry) => entry.row);

        setSummary({
          totalSalesLkr: rangeSalesLkr,
          totalExpensesLkr: rangeExpensesLkr,
          totalPurchasesLkr: rangePurchasesLkr,
          totalCreditFutureSettlementLkr: creditFutureSettlementLkr,
          monthlyRevenueSeries,
          monthlyRevenueLabels,
          weeklyAverageSalesSeries,
          weeklyAverageSalesLabels: [
            'Mon',
            'Tue',
            'Wed',
            'Thu',
            'Fri',
            'Sat',
            'Sun',
          ],
          newCustomersInRange: uniqueCustomersInRange.size,
          newCustomersLast7Days: uniqueCustomersWeekly.size,
          lowStockItems,
          purchaseCreditSummaries,
          recentOrders,
          topSellingItems,
        });
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to load dashboard summary.',
        );
      } finally {
        setIsLoading(false);
      }
    };

    void loadSummary();
  }, [router, appliedDateFilter, appliedTopItemsLimit]);

  const statsRangeLabel = toRangeLabel(
    appliedDateFilter.startDate,
    appliedDateFilter.endDate,
  );
  const todayStr = useMemo(() => toDateInputValue(new Date()), []);

  const handleApplyDateFilter = () => {
    if (!dateFilter.startDate || !dateFilter.endDate) {
      setFilterError('Start date and end date are required.');
      return;
    }

    if (dateFilter.startDate > dateFilter.endDate) {
      setFilterError('Start date cannot be after end date.');
      return;
    }

    setFilterError('');
    setAppliedDateFilter(dateFilter);
  };

  const handleApplyTopItemsLimit = () => {
    const parsedLimit = Number(topItemsLimitInput);
    if (!Number.isFinite(parsedLimit) || parsedLimit < 1 || parsedLimit > 20) {
      setError('Top items limit must be a number between 1 and 20.');
      return;
    }

    setError('');
    setAppliedTopItemsLimit(Math.trunc(parsedLimit));
  };

  const handleResetDefaultRange = () => {
    setFilterError('');
    const resetRange = {
      startDate: defaultStartDate,
      endDate: defaultEndDate,
    };
    setDateFilter(resetRange);
    setAppliedDateFilter(resetRange);
    setTopItemsLimitInput(String(defaultTopItemsLimit));
    setAppliedTopItemsLimit(defaultTopItemsLimit);
    setShowCustomRangePicker(false);
  };

  const monthlyChartOptions: ApexOptions = {
    chart: {
      type: 'line',
      toolbar: { show: false },
      fontFamily: 'Outfit, sans-serif',
      animations: { enabled: true, speed: 400 },
    },
    stroke: {
      curve: 'smooth',
      width: 3,
    },
    markers: { size: 4 },
    dataLabels: { enabled: false },
    colors: ['#22c55e'],
    xaxis: {
      categories: summary.monthlyRevenueLabels,
      axisBorder: { show: false },
      axisTicks: { show: false },
      labels: { rotate: -35 },
    },
    yaxis: {
      labels: {
        formatter: (value) => `LKR ${Math.round(value).toLocaleString()}`,
      },
    },
    grid: { borderColor: '#e5e7eb' },
    tooltip: {
      y: { formatter: (value) => `LKR ${Number(value).toLocaleString()}` },
    },
  };

  const chartSeries = [
    {
      name: 'Monthly Revenue',
      data: summary.monthlyRevenueSeries,
    },
  ];

  const weeklyChartOptions: ApexOptions = {
    chart: {
      type: 'bar',
      toolbar: { show: false },
      fontFamily: 'Outfit, sans-serif',
      animations: { enabled: true, speed: 400 },
    },
    plotOptions: {
      bar: {
        columnWidth: '48%',
        borderRadius: 6,
      },
    },
    dataLabels: { enabled: false },
    colors: ['#465fff'],
    xaxis: {
      categories: summary.weeklyAverageSalesLabels,
      axisBorder: { show: false },
      axisTicks: { show: false },
    },
    yaxis: {
      labels: {
        formatter: (value) => `LKR ${Math.round(value).toLocaleString()}`,
      },
    },
    grid: { borderColor: '#e5e7eb' },
    tooltip: {
      y: { formatter: (value) => `LKR ${Number(value).toLocaleString()}` },
    },
  };

  const weeklyChartSeries = [
    {
      name: 'Avg daily sales by weekday',
      data: summary.weeklyAverageSalesSeries,
    },
  ];

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-theme-xs dark:border-gray-800 dark:bg-white/3 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
            <CalenderIcon className="size-4" />
            {statsRangeLabel}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCustomRangePicker((prev) => !prev)}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-700 transition hover:border-brand-400 hover:text-brand-600 dark:border-gray-700 dark:text-gray-200 dark:hover:border-brand-500"
            >
              {showCustomRangePicker
                ? 'Hide Custom Date Range'
                : 'Custom Date Range'}
            </button>
            <button
              type="button"
              onClick={handleResetDefaultRange}
              className="inline-flex h-10 items-center justify-center rounded-lg bg-gray-100 px-4 text-sm font-medium text-gray-700 transition hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
            >
              Reset to Default
            </button>
          </div>
        </div>
        {showCustomRangePicker ? (
          <div className="mt-4 grid grid-cols-1 gap-3 border-t border-gray-200 pt-4 sm:grid-cols-[1fr_1fr_auto] dark:border-gray-800">
            <FlatpickrDateInput
              label="Start Date"
              value={dateFilter.startDate}
              onChange={(dateStr) =>
                setDateFilter((prev) => ({ ...prev, startDate: dateStr }))
              }
              maxDate={dateFilter.endDate || todayStr}
            />
            <FlatpickrDateInput
              label="End Date"
              value={dateFilter.endDate}
              onChange={(dateStr) =>
                setDateFilter((prev) => ({ ...prev, endDate: dateStr }))
              }
              minDate={dateFilter.startDate}
              maxDate={todayStr}
            />
            <button
              type="button"
              onClick={handleApplyDateFilter}
              className="inline-flex h-11 items-center justify-center self-end rounded-lg bg-brand-500 px-4 text-sm font-medium text-white hover:bg-brand-600"
            >
              Apply Range
            </button>
          </div>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          {error}
        </div>
      ) : null}
      {filterError ? (
        <div className="rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          {filterError}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title="Total Sales"
          value={new Intl.NumberFormat('en-LK', {
            style: 'currency',
            currency: 'LKR',
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }).format(summary.totalSalesLkr)}
          icon={
            <DollarLineIcon className="size-6 text-success-600 dark:text-success-400" />
          }
          accentClassName="bg-success-50 dark:bg-success-500/10"
          description={`${statsRangeLabel} (filtered)`}
          isLoading={isLoading}
        />
        <MetricCard
          title="Total Expenses"
          value={new Intl.NumberFormat('en-LK', {
            style: 'currency',
            currency: 'LKR',
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }).format(summary.totalExpensesLkr)}
          icon={
            <ReceiptIcon className="size-6 text-error-600 dark:text-error-400" />
          }
          accentClassName="bg-error-50 dark:bg-error-500/10"
          description={`${statsRangeLabel} (filtered)`}
          isLoading={isLoading}
        />
        <MetricCard
          title="Total Purchases"
          value={new Intl.NumberFormat('en-LK', {
            style: 'currency',
            currency: 'LKR',
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }).format(summary.totalPurchasesLkr)}
          icon={
            <SupplierIcon className="size-6 text-brand-600 dark:text-brand-400" />
          }
          accentClassName="bg-brand-50 dark:bg-brand-500/10"
          description={`${statsRangeLabel} (filtered)`}
          isLoading={isLoading}
        />
        <MetricCard
          title="Total Credit Future Settlement"
          value={new Intl.NumberFormat('en-LK', {
            style: 'currency',
            currency: 'LKR',
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }).format(summary.totalCreditFutureSettlementLkr)}
          icon={
            <DollarLineIcon className="size-6 text-brand-600 dark:text-brand-400" />
          }
          accentClassName="bg-brand-50 dark:bg-brand-500/10"
          description={`${statsRangeLabel} (filtered)`}
          isLoading={isLoading}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-theme-xs transition-all duration-300 dark:border-gray-800 dark:bg-white/3">
          <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Monthly Revenue Trend
          </h2>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            Full-year monthly revenue summary (Jan-Dec)
          </p>
          <div className="mt-4">
            {isLoading ? (
              <div className="h-[280px] animate-pulse rounded-xl bg-gray-100 dark:bg-gray-800" />
            ) : summary.monthlyRevenueSeries.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-gray-400">
                No monthly sales data available.
              </p>
            ) : (
              <ReactApexChart
                options={monthlyChartOptions}
                series={chartSeries}
                type="line"
                height={280}
              />
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-theme-xs transition-all duration-300 dark:border-gray-800 dark:bg-white/3">
          <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Weekly Sales Summary
          </h2>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            Average daily sales per weekday in selected range (total ÷ number of
            Mon–Sun days; void/cancelled excluded)
          </p>
          <div className="mt-4">
            {isLoading ? (
              <div className="h-[280px] animate-pulse rounded-xl bg-gray-100 dark:bg-gray-800" />
            ) : summary.weeklyAverageSalesSeries.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-gray-400">
                No weekly sales data available.
              </p>
            ) : (
              <ReactApexChart
                options={weeklyChartOptions}
                series={weeklyChartSeries}
                type="bar"
                height={280}
              />
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-theme-xs dark:border-gray-800 dark:bg-white/3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-gray-800 dark:text-white/90">
              <UserIcon className="size-5 text-brand-600 dark:text-brand-400" />
              New Customers
            </h2>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => router.push('/manage-customers')}
            >
              View All
            </Button>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-gray-50 px-4 py-3 dark:bg-gray-900/50">
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {statsRangeLabel}
              </p>
              <p className="text-xl font-semibold text-gray-800 dark:text-white/90">
                {summary.newCustomersInRange.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl bg-gray-50 px-4 py-3 dark:bg-gray-900/50">
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Last 7 days
              </p>
              <p className="text-xl font-semibold text-gray-800 dark:text-white/90">
                {summary.newCustomersLast7Days.toLocaleString()}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-theme-xs dark:border-gray-800 dark:bg-white/3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-gray-800 dark:text-white/90">
              <AlertIcon className="size-5 text-warning-600 dark:text-warning-400" />
              Low Stock Alert
            </h2>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => router.push('/manage-inventory/items')}
            >
              View All
            </Button>
          </div>
          <div className="mt-4 max-h-48 space-y-2 overflow-y-auto pr-1">
            {isLoading ? (
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Loading low stock items...
              </p>
            ) : summary.lowStockItems.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-gray-400">
                No low-stock alerts right now.
              </p>
            ) : (
              summary.lowStockItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-800"
                >
                  <p className="truncate pr-3 text-sm text-gray-700 dark:text-gray-200">
                    {item.name}
                  </p>
                  <p className="shrink-0 text-sm font-semibold text-error-600 dark:text-error-400">
                    {item.stockQty.toLocaleString()} left (min{' '}
                    {item.minStock.toLocaleString()})
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-theme-xs dark:border-gray-800 dark:bg-white/3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-gray-800 dark:text-white/90">
              <DollarLineIcon className="size-5 text-brand-600 dark:text-brand-400" />
              Purchase Credit Summary
            </h2>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => router.push('/manage-purchases/summary')}
            >
              View All
            </Button>
          </div>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            Unsettled credit purchases with an outstanding balance
          </p>
          <div className="mt-4 max-h-48 space-y-2 overflow-y-auto pr-1">
            {isLoading ? (
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Loading purchase credits...
              </p>
            ) : summary.purchaseCreditSummaries.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-gray-400">
                No pending purchase credits.
              </p>
            ) : (
              summary.purchaseCreditSummaries.map((record) => (
                <div
                  key={record.id}
                  className="rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-800"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="truncate text-sm font-medium text-gray-700 dark:text-gray-200">
                      {record.supplierName}
                    </p>
                    <p className="shrink-0 text-sm font-semibold text-brand-700 dark:text-brand-300">
                      {new Intl.NumberFormat('en-LK', {
                        style: 'currency',
                        currency: 'LKR',
                        minimumFractionDigits: 2,
                      }).format(record.amount)}
                    </p>
                  </div>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    {record.dateLabel}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.35fr_0.95fr]">
        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-theme-xs dark:border-gray-800 dark:bg-white/3">
          <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Recent Orders
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-800">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  <th className="px-3 py-3">Invoice ID</th>
                  <th className="px-3 py-3">Customer</th>
                  <th className="px-3 py-3">Amount</th>
                  <th className="px-3 py-3">Payment Status</th>
                  <th className="px-3 py-3">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {isLoading ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                    >
                      Loading recent orders...
                    </td>
                  </tr>
                ) : summary.recentOrders.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                    >
                      No recent orders available.
                    </td>
                  </tr>
                ) : (
                  summary.recentOrders.map((order, idx) => (
                    <tr
                      key={`${order.invoiceId}-${idx}`}
                      className="hover:bg-gray-50/70 dark:hover:bg-white/5"
                    >
                      <td className="px-3 py-3 text-sm text-gray-700 dark:text-gray-200">
                        {order.invoiceId}
                      </td>
                      <td className="px-3 py-3 text-sm text-gray-700 dark:text-gray-200">
                        {order.customer}
                      </td>
                      <td className="px-3 py-3 text-sm font-medium text-gray-800 dark:text-white/90">
                        {new Intl.NumberFormat('en-LK', {
                          style: 'currency',
                          currency: 'LKR',
                          minimumFractionDigits: 2,
                        }).format(order.amount)}
                      </td>
                      <td className="px-3 py-3 text-sm">
                        <span className="inline-flex rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700 dark:bg-gray-800 dark:text-gray-300">
                          {order.paymentStatus}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                        {order.timeLabel}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-theme-xs dark:border-gray-800 dark:bg-white/3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              Top-Selling Items
            </h2>
            <div className="flex items-end gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-300">
                  Limit
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  step={1}
                  value={topItemsLimitInput}
                  onChange={(event) =>
                    setTopItemsLimitInput(event.target.value)
                  }
                  className="h-9 w-20 rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-800 outline-none transition focus:border-brand-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
                />
              </div>
              <button
                type="button"
                onClick={handleApplyTopItemsLimit}
                className="inline-flex h-9 items-center justify-center rounded-lg bg-brand-500 px-3 text-sm font-medium text-white hover:bg-brand-600"
              >
                Apply
              </button>
            </div>
          </div>
          <div className="mt-3 max-h-[420px] space-y-2 overflow-y-auto pr-1">
            {isLoading ? (
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Loading top-selling items...
              </p>
            ) : summary.topSellingItems.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-gray-400">
                No top-selling item data available yet.
              </p>
            ) : (
              summary.topSellingItems.map((item, index) => {
                const maxQty = Math.max(
                  ...summary.topSellingItems.map((entry) => entry.qty),
                  1,
                );
                const fillPercent =
                  item.qty > 0
                    ? Math.max(8, Math.round((item.qty / maxQty) * 100))
                    : 8;

                return (
                  <div
                    key={`${item.name}-${index}`}
                    className="rounded-lg border border-gray-200 px-3 py-2.5 dark:border-gray-800"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-500/10 text-[11px] font-semibold text-brand-600 dark:text-brand-400">
                          {item.rank || index + 1}
                        </span>
                        <span className="truncate text-gray-700 dark:text-gray-200">
                          {item.name}
                        </span>
                      </div>
                      <div className="text-right">
                        <p className="shrink-0 text-xs font-medium text-gray-600 dark:text-gray-300">
                          {item.qty > 0
                            ? `${item.qty} sold`
                            : 'No sales qty yet'}
                        </p>
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                          {new Intl.NumberFormat('en-LK', {
                            style: 'currency',
                            currency: 'LKR',
                            minimumFractionDigits: 2,
                          }).format(item.revenue)}
                        </p>
                      </div>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-gray-100 dark:bg-gray-800">
                      <div
                        className="h-1.5 rounded-full bg-brand-500 transition-all duration-300"
                        style={{ width: `${fillPercent}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white px-4 py-3 text-center text-sm text-gray-600 shadow-theme-xs dark:border-gray-800 dark:bg-white/3 dark:text-gray-300">
        Snapserve - A product of Rispit | Made in Jaffna with {'<3'}
      </div>
    </section>
  );
}
