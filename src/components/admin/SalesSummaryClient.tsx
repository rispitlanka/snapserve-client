"use client";

import { AdminTableFrame, Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/admin/AdminTable";
import AppLoader from "@/components/common/AppLoader";
import ClientTablePagination from "@/components/common/ClientTablePagination";
import Input from "@/components/form/input/InputField";
import Label from "@/components/form/Label";
import Button from "@/components/ui/button/Button";
import { DocsIcon, DollarLineIcon, EyeIcon, PendingIcon, PlusIcon, ReceiptIcon, ShootingStarIcon } from "@/icons";
import { AuthSession, ROLE_DASHBOARD_ROUTE, getAuthSession } from "@/lib/auth";
import { formatDateTimeForDisplay } from "@/lib/format";
import { useClientPagedSlice } from "@/lib/pagination/clientPaging";
import {
  derivePaymentSummaryFromSalesRows,
  fetchCurrentAccountOrders,
  fetchOrderSalesRows,
  fetchTodayPaymentSummary,
} from "@/lib/sales/api";
import { formatPaymentStatusLabel, formatSaleStatusLabel, formatSalesSummaryPaymentStatusCell } from "@/lib/sales/format";
import PrintRoundedIcon from "@mui/icons-material/PrintRounded";
import WhatsAppIcon from "@mui/icons-material/WhatsApp";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";

const summaryHeaderSortClass =
  "h-10 min-w-48 rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";

const SALES_ROLES = ["admin", "cashier"] as const;

type SalesSortOption = "recent" | "oldest" | "invoice" | "total_high" | "total_low" | "net_high" | "net_low";

type CompactSummaryCard = {
  title: string;
  value: string;
  iconClassName: string;
  icon: ReactNode;
};

const getField = (record: Record<string, unknown>, keys: string[], fallback = "—"): string => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return fallback;
};

const toNumber = (value: unknown): number => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
};

const formatMoney = (value: unknown) =>
  toNumber(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const summaryValue = (record: Record<string, unknown> | null, key: string): string =>
  record ? formatMoney(record[key]) : formatMoney(0);

const loyaltyRedeemedFromRows = (rows: Array<Record<string, unknown>>) =>
  rows.reduce((acc, row) => acc + toNumber(row.loyaltyPointsUsed ?? row.loyalty_points_used), 0);

const getCurrentAccountOrderAmount = (order: Record<string, unknown>): number =>
  toNumber(order.totalAmount ?? order.netAmount ?? order.billTotal ?? order.amount ?? order.grandTotal);

const getCurrentAccountOrderDateMs = (order: Record<string, unknown>): number => {
  const raw = getField(order, ["invoiceDate", "createdAt", "created_at", "date"], "");
  if (!raw) return 0;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
};

const isCurrentAccountRefunded = (order: Record<string, unknown>): boolean => {
  const status = getField(order, ["status", "paymentStatus", "payment_status"], "").toUpperCase();
  if (status.includes("REFUND")) return true;
  return toNumber(order.returnedAmount ?? order.returned_amount) > 0;
};

const isCurrentAccountVoided = (order: Record<string, unknown>): boolean => {
  const status = getField(order, ["status", "paymentStatus", "payment_status", "orderStatus", "order_status"], "").toUpperCase();
  return status.includes("VOID") || status.includes("CANCEL");
};

const getCurrentAccountOrderNo = (order: Record<string, unknown>): string =>
  getField(order, ["invoiceId", "invoice_id", "saleOrderId", "sale_order_id", "id"], "-");

const actionIconButtonClass =
  "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-300 text-gray-600 transition hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/10";

const formatInvoiceDisplay = (rawInvoiceId: string): string => {
  if (!rawInvoiceId || rawInvoiceId === "—") return rawInvoiceId;

  const segments = rawInvoiceId
    .split(/[-_]+/)
    .map((segment) => segment.trim())
    .filter(Boolean);
  const targetSegment = segments[2] ?? segments[segments.length - 1] ?? rawInvoiceId;
  return targetSegment.slice(-5);
};

export default function SalesSummaryClient() {
  const router = useRouter();
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [salesRows, setSalesRows] = useState<Array<Record<string, unknown>>>([]);
  const [paymentSummary, setPaymentSummary] = useState<Record<string, unknown> | null>(null);
  const [currentAccountOrders, setCurrentAccountOrders] = useState<Array<Record<string, unknown>>>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingCurrentAccountOrders, setIsLoadingCurrentAccountOrders] = useState(false);
  const [error, setError] = useState("");
  const [currentAccountOrdersError, setCurrentAccountOrdersError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortOption, setSortOption] = useState<SalesSortOption>("recent");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    const initialize = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace("/signin");
        return;
      }
      setAuthSession(session);
      if (!SALES_ROLES.includes(session.user.role as (typeof SALES_ROLES)[number])) {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }

      setSessionReady(true);
      setIsLoading(true);
      setError("");

      try {
        const [salesList, summaryFromApi] = await Promise.all([
          fetchOrderSalesRows(session.accessToken),
          fetchTodayPaymentSummary(session.accessToken),
        ]);

        setSalesRows(salesList);
        setPaymentSummary(summaryFromApi ?? derivePaymentSummaryFromSalesRows(salesList));
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Failed to load sales.");
      } finally {
        setIsLoading(false);
      }
    };

    void initialize();
  }, [router]);

  useEffect(() => {
    const loadCurrentAccountOrders = async () => {
      if (!authSession) {
        setCurrentAccountOrders([]);
        setCurrentAccountOrdersError("");
        return;
      }

      setIsLoadingCurrentAccountOrders(true);
      setCurrentAccountOrders([]);
      setCurrentAccountOrdersError("");

      try {
        const orders = await fetchCurrentAccountOrders(authSession.accessToken);
        setCurrentAccountOrders(orders);
      } catch (loadError) {
        setCurrentAccountOrdersError(loadError instanceof Error ? loadError.message : "Failed to load current account orders.");
      } finally {
        setIsLoadingCurrentAccountOrders(false);
      }
    };

    void loadCurrentAccountOrders();
  }, [authSession]);

  const filtered = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return salesRows;

    return salesRows.filter((row) => {
      const searchable = [
        getField(row, ["invoiceId", "id"]),
        getField(row, ["invoiceDate", "createdAt"]),
        getField(row, ["type", "saleType"]),
        formatSalesSummaryPaymentStatusCell(row),
        formatPaymentStatusLabel(row),
        formatSaleStatusLabel(row),
        getField(row, ["remarks"]),
        String(toNumber(row.totalAmount)),
        String(toNumber(row.netAmount)),
      ]
        .join(" ")
        .toLowerCase();

      return searchable.includes(query);
    });
  }, [salesRows, searchQuery]);

  const sorted = useMemo(() => {
    const list = [...filtered];

    const rowTs = (r: Record<string, unknown>) => {
      const parsed = Date.parse(getField(r, ["invoiceDate", "createdAt"], ""));
      return Number.isFinite(parsed) ? parsed : 0;
    };

    if (sortOption === "recent") list.sort((a, b) => rowTs(b) - rowTs(a));
    else if (sortOption === "oldest") list.sort((a, b) => rowTs(a) - rowTs(b));
    else if (sortOption === "invoice") {
      list.sort((a, b) =>
        getField(a, ["invoiceId", "id"]).localeCompare(getField(b, ["invoiceId", "id"]), undefined, {
          sensitivity: "base",
        })
      );
    } else if (sortOption === "total_high") list.sort((a, b) => toNumber(b.totalAmount) - toNumber(a.totalAmount));
    else if (sortOption === "total_low") list.sort((a, b) => toNumber(a.totalAmount) - toNumber(b.totalAmount));
    else if (sortOption === "net_high") list.sort((a, b) => toNumber(b.netAmount) - toNumber(a.netAmount));
    else if (sortOption === "net_low") list.sort((a, b) => toNumber(a.netAmount) - toNumber(b.netAmount));

    return list;
  }, [filtered, sortOption]);

  const sortedCurrentAccountOrders = useMemo(() => {
    return [...currentAccountOrders].sort((a, b) => getCurrentAccountOrderDateMs(b) - getCurrentAccountOrderDateMs(a));
  }, [currentAccountOrders]);

  const summaryCards = useMemo<CompactSummaryCard[]>(() => {
    return [
      {
        title: "Payment received",
        value: summaryValue(paymentSummary, "paymentReceived"),
        iconClassName: "bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400",
        icon: <DollarLineIcon className="size-4" />,
      },
      {
        title: "Cash payment",
        value: summaryValue(paymentSummary, "cashPayment"),
        iconClassName: "bg-success-50 text-success-600 dark:bg-success-500/10 dark:text-success-400",
        icon: <ShootingStarIcon className="size-4" />,
      },
      {
        title: "Card payment",
        value: summaryValue(paymentSummary, "cardPayment"),
        iconClassName: "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400",
        icon: <ReceiptIcon className="size-4" />,
      },
      {
        title: "Bank transfer",
        value: summaryValue(paymentSummary, "bankTransfer"),
        iconClassName: "bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300",
        icon: <DocsIcon className="size-4" />,
      },
      {
        title: "Credit sales",
        value: summaryValue(paymentSummary, "creditSales"),
        iconClassName: "bg-warning-50 text-warning-600 dark:bg-warning-500/10 dark:text-warning-400",
        icon: <PendingIcon className="size-4" />,
      },
      {
        title: "Total voided",
        value: summaryValue(paymentSummary, "totalVoided"),
        iconClassName: "bg-error-50 text-error-600 dark:bg-error-500/10 dark:text-error-400",
        icon: <DocsIcon className="size-4" />,
      },
      {
        title: "Total refunds",
        value: summaryValue(paymentSummary, "totalRefunds"),
        iconClassName: "bg-error-50 text-error-600 dark:bg-error-500/10 dark:text-error-400",
        icon: <DocsIcon className="size-4" />,
      },
      // {
      //   title: "Redeemed loyalty",
      //   value: formatMoney(loyaltyRedeemedFromRows(salesRows)),
      //   iconClassName: "bg-fuchsia-50 text-fuchsia-600 dark:bg-fuchsia-500/10 dark:text-fuchsia-400",
      //   icon: <BoltIcon className="size-4" />,
      // },
    ];
  }, [paymentSummary, salesRows]);

  const paged = useClientPagedSlice(sorted, page, pageSize);

  useEffect(() => {
    if (paged.safePage !== page) setPage(paged.safePage);
  }, [paged.safePage, page]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, sortOption]);

  if (!sessionReady) return <AppLoader message="Loading sales..." />;
  if (isLoading && salesRows.length === 0) return <AppLoader message="Loading sales..." />;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        <h1 className="min-w-0 shrink-0 text-2xl font-semibold text-gray-800 dark:text-white/90">Sales Summary</h1>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-4 lg:min-w-0 lg:flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-gray-400">Sort</span>
            <select
              id="sales-summary-sort"
              value={sortOption}
              onChange={(event) => setSortOption(event.target.value as SalesSortOption)}
              className={summaryHeaderSortClass}
            >
              <option value="recent">Invoice date (newest)</option>
              <option value="oldest">Invoice date (oldest)</option>
              <option value="invoice">Invoice ID (A-Z)</option>
              <option value="total_high">Total amount (high to low)</option>
              <option value="total_low">Total amount (low to high)</option>
              <option value="net_high">Net amount (high to low)</option>
              <option value="net_low">Net amount (low to high)</option>
            </select>
          </div>
          <Button
            type="button"
            size="sm"
            className="shrink-0"
            startIcon={<PlusIcon className="size-4" />}
            onClick={() => router.push("/pos")}
          >
            Add
          </Button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {summaryCards.map((card) => (
          <div key={card.title} className="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-white/5">
            <div className="flex items-center gap-2">
              <span className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${card.iconClassName}`}>{card.icon}</span>
              <p className="text-xs font-medium text-gray-600 dark:text-gray-400">{card.title}</p>
            </div>
            <p className="mt-2 text-base font-semibold text-gray-900 dark:text-white/90">{card.value}</p>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
        <div className="flex items-center justify-between gap-3 border-b border-gray-200 p-4 dark:border-gray-800">
          <div>
            <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">Current Account Orders</h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Orders created under the active cashier register session.
            </p>
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400">{sortedCurrentAccountOrders.length} order(s)</p>
        </div>

        {isLoadingCurrentAccountOrders ? (
          <div className="p-4 text-sm text-gray-500 dark:text-gray-400">Loading current account orders...</div>
        ) : currentAccountOrdersError ? (
          <div className="p-4 text-sm text-gray-500 dark:text-gray-400">{currentAccountOrdersError}</div>
        ) : sortedCurrentAccountOrders.length === 0 ? (
          <div className="p-4 text-sm text-gray-500 dark:text-gray-400">No current account orders found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[900px] divide-y divide-gray-200 dark:divide-gray-700">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  <th className="px-4 py-3">Order No</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Payment Status</th>
                  <th className="px-4 py-3">Invoice Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {sortedCurrentAccountOrders.map((order, index) => {
                  const orderNo = getCurrentAccountOrderNo(order);
                  const amount = getCurrentAccountOrderAmount(order);
                  const refunded = isCurrentAccountRefunded(order);
                  const voided = isCurrentAccountVoided(order);
                  const statusLabel = formatSaleStatusLabel(order);
                  const paymentStatus = formatPaymentStatusLabel(order);

                  return (
                    <tr key={`${orderNo}-${index}`} className="hover:bg-gray-50/70 dark:hover:bg-white/5">
                      <td className="px-4 py-3 text-sm font-medium text-gray-800 dark:text-gray-100">{orderNo}</td>
                      <td className="px-4 py-3 text-sm">
                        {refunded ? (
                          <span className="inline-flex items-center rounded-full border border-error-200 bg-error-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300">
                            Refunded
                          </span>
                        ) : voided ? (
                          <span className="inline-flex items-center rounded-full border border-error-200 bg-error-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300">
                            VOIDED
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-gray-700 dark:border-gray-700 dark:bg-white/5 dark:text-gray-300">
                            {statusLabel}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-sm text-gray-800 dark:text-gray-100">
                        {formatMoney(amount)}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-300">{paymentStatus}</td>
                      <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-300">
                        {formatDateTimeForDisplay(getField(order, ["invoiceDate", "createdAt", "date"], ""))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
        <div className="border-b border-gray-200 p-4 dark:border-gray-800">
          <Label htmlFor="sales-summary-search" className="text-xs font-medium text-gray-600 dark:text-gray-400">
            Search sales
          </Label>
          <Input
            id="sales-summary-search"
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Invoice ID, type, payment status, amounts, remarks..."
            className="mt-1.5 h-10! md:max-w-lg"
          />
        </div>

        <div className="p-4">
          <AdminTableFrame>
            <Table className="min-w-[1200px] divide-y divide-gray-200 dark:divide-gray-700">
              <TableHeader>
                <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3">#</TableCell>
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3">Invoice ID</TableCell>
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3">Invoice date</TableCell>
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3">Type</TableCell>
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3 text-right">Total amount</TableCell>
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3 text-right">Discount</TableCell>
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3 text-right">Net amount</TableCell>
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3">Payment status</TableCell>
                  <TableCell isHeader className="min-w-32 px-3 py-3">Remarks</TableCell>
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3 text-right">Actions</TableCell>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={10} className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400">
                      Loading sales...
                    </TableCell>
                  </TableRow>
                ) : salesRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400">
                      No sales found.
                    </TableCell>
                  </TableRow>
                ) : sorted.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400">
                      No sales match your search.
                    </TableCell>
                  </TableRow>
                ) : (
                  paged.slice.map((row, idx) => {
                    const rowNum = (paged.safePage - 1) * pageSize + idx + 1;
                    const rowId = getField(row, ["id"], "");
                    const detailsRouteId = getField(row, ["invoiceId", "saleOrderId", "id"], "");

                    return (
                      <TableRow key={`${rowId || detailsRouteId || "sale"}-${idx}`} className="hover:bg-gray-50/70 dark:hover:bg-white/5">
                        <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">{rowNum}</TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-brand-600 dark:text-brand-400">
                          {formatInvoiceDisplay(getField(row, ["invoiceId", "id"]))}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {formatDateTimeForDisplay(getField(row, ["invoiceDate", "createdAt"], ""))}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {getField(row, ["type", "saleType"])}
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
                        <TableCell className="max-w-xs truncate px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {getField(row, ["remarks"])}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              className={actionIconButtonClass}
                              aria-label="Share via WhatsApp"
                              title="Share via WhatsApp"
                            >
                              <WhatsAppIcon className="size-4" />
                            </button>
                            <button
                              type="button"
                              className={actionIconButtonClass}
                              aria-label="Print invoice"
                              title="Print invoice"
                              disabled
                            >
                              <PrintRoundedIcon className="size-4" />
                            </button>
                            <button
                              type="button"
                              className={actionIconButtonClass}
                              aria-label="View invoice"
                              title="View invoice"
                              disabled={!detailsRouteId}
                              onClick={() => {
                                if (detailsRouteId) router.push(`/manage-sales/${encodeURIComponent(detailsRouteId)}`);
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
    </section>
  );
}
