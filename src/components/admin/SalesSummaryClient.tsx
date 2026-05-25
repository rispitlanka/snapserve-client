"use client";

import { AdminTableFrame, Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/admin/AdminTable";
import AppLoader from "@/components/common/AppLoader";
import ClientTablePagination from "@/components/common/ClientTablePagination";
import Input from "@/components/form/input/InputField";
import Label from "@/components/form/Label";
import Button from "@/components/ui/button/Button";
import { DocsIcon, DollarLineIcon, EyeIcon, PendingIcon, PlusIcon, ReceiptIcon, ShootingStarIcon } from "@/icons";
import { ROLE_DASHBOARD_ROUTE, getAuthSession } from "@/lib/auth";
import { formatDateTimeForDisplay } from "@/lib/format";
import { useClientPagedSlice } from "@/lib/pagination/clientPaging";
import { loadPrintTemplate } from "@/lib/printing/api";
import { readPersistedPrintSettings } from "@/lib/printing/storage";
import { renderBillTemplatePreview } from "@/lib/printing/template-composer";
import type { OrderType } from "@/lib/printing/types";
import {
    derivePaymentSummaryFromSalesRows,
    fetchCurrentAccountOrders,
    fetchOrderByInvoiceId,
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

const resolveObject = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
};

const resolveItems = (order: Record<string, unknown>): Array<Record<string, unknown>> => {
  const nestedOrder = resolveObject(order.order);
  if (nestedOrder) {
    const nestedItems = resolveItems(nestedOrder);
    if (nestedItems.length > 0) return nestedItems;
  }

  const candidates = [
    order.items,
    order.orderItems,
    order.order_items,
    order.invoiceItems,
    order.invoice_items,
    order.lines,
    order.lineItems,
    order.line_items,
  ];

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate as Array<Record<string, unknown>>;
  }

  return [];
};

const resolvePersonName = (order: Record<string, unknown>, key: "placedBy" | "receivedBy"): string => {
  const nested = resolveObject(order.order);
  const source = nested ?? order;
  const obj = resolveObject(source[key]);
  if (!obj) return "";
  return getField(obj, ["name"], "");
};

const resolveCustomer = (order: Record<string, unknown>): string => {
  const nested = resolveObject(order.order);
  const direct =
    getField(order, ["customerName", "customer_name", "customerFullName", "customer_full_name"], "") ||
    getField(nested ?? {}, ["customerName", "customer_name", "customerFullName", "customer_full_name"], "");
  if (direct) return direct;

  const customerObj = resolveObject(
    nested?.customer ??
      order.customer ??
      nested?.customerDetails ??
      order.customerDetails ??
      nested?.customerInfo ??
      order.customerInfo ??
      nested?.selectedCustomer ??
      order.selectedCustomer
  );

  return customerObj ? getField(customerObj, ["name", "customerName", "fullName", "displayName"], "") : "";
};

const resolveOrderType = (order: Record<string, unknown>): OrderType => {
  const raw = getField(order, ["orderType", "type", "saleType"], "").toUpperCase();
  if (raw === "DINEIN" || raw === "DINE-IN") return "dine-in";
  if (raw === "DELIVERY") return "delivery";
  if (raw === "ONLINE") return "online";
  return "takeaway";
};

const formatMoney = (value: unknown) =>
  toNumber(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const summaryValue = (record: Record<string, unknown> | null, keys: string[]): string => {
  if (!record) return formatMoney(0);
  for (const key of keys) {
    if (record[key] !== undefined && record[key] !== null) {
      return formatMoney(record[key]);
    }
  }
  return formatMoney(0);
};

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
  const [sessionReady, setSessionReady] = useState(false);
  const [activeRole, setActiveRole] = useState<(typeof SALES_ROLES)[number] | null>(null);
  const [salesRows, setSalesRows] = useState<Array<Record<string, unknown>>>([]);
  const [paymentSummary, setPaymentSummary] = useState<Record<string, unknown> | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortOption, setSortOption] = useState<SalesSortOption>("recent");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [printingOrderId, setPrintingOrderId] = useState("");

  useEffect(() => {
    const initialize = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace("/signin");
        return;
      }
      if (!SALES_ROLES.includes(session.user.role as (typeof SALES_ROLES)[number])) {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }
      const role = session.user.role as (typeof SALES_ROLES)[number];

      setSessionReady(true);
      setActiveRole(role);
      setIsLoading(true);
      setError("");

      try {
        const [rows, summaryResponse] = await Promise.all([
          role === "cashier"
            ? fetchCurrentAccountOrders(session.accessToken)
            : fetchOrderSalesRows(session.accessToken),
          fetchTodayPaymentSummary(session.accessToken),
        ]);

        setSalesRows(rows);
        setPaymentSummary(summaryResponse ?? derivePaymentSummaryFromSalesRows(rows));
      } catch (loadError) {
        const fallbackMessage = role === "cashier" ? "Failed to load current account orders." : "Failed to load sales.";
        setError(loadError instanceof Error ? loadError.message : fallbackMessage);
      } finally {
        setIsLoading(false);
      }
    };

    void initialize();
  }, [router]);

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

  const summaryCards = useMemo<CompactSummaryCard[]>(() => {
    return [
      {
        title: "Payment received",
        value: summaryValue(paymentSummary, ["paymentReceived", "payment_received", "totalAmount", "total_amount"]),
        iconClassName: "bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400",
        icon: <DollarLineIcon className="size-4" />,
      },
      {
        title: "Cash payment",
        value: summaryValue(paymentSummary, ["cashPayment", "cash_payment", "cash"]),
        iconClassName: "bg-success-50 text-success-600 dark:bg-success-500/10 dark:text-success-400",
        icon: <ShootingStarIcon className="size-4" />,
      },
      {
        title: "Card payment",
        value: summaryValue(paymentSummary, ["cardPayment", "card_payment", "card"]),
        iconClassName: "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400",
        icon: <ReceiptIcon className="size-4" />,
      },
      {
        title: "Bank transfer",
        value: summaryValue(paymentSummary, ["bankTransfer", "bank_transfer", "bank"]),
        iconClassName: "bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300",
        icon: <DocsIcon className="size-4" />,
      },
      {
        title: "Credit sales",
        value: summaryValue(paymentSummary, ["creditSales", "credit_sales", "credit"]),
        iconClassName: "bg-warning-50 text-warning-600 dark:bg-warning-500/10 dark:text-warning-400",
        icon: <PendingIcon className="size-4" />,
      },
      {
        title: "Total voided",
        value: summaryValue(paymentSummary, ["totalVoided", "total_voided", "voidAmount", "void_amount"]),
        iconClassName: "bg-error-50 text-error-600 dark:bg-error-500/10 dark:text-error-400",
        icon: <DocsIcon className="size-4" />,
      },
      {
        title: "Total refunds",
        value: summaryValue(paymentSummary, ["totalRefunds", "total_refunds", "refundAmount", "refund_amount"]),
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
  }, [paymentSummary]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const effectivePage = Math.min(Math.max(1, page), totalPages);
  const paged = useClientPagedSlice(sorted, effectivePage, pageSize);

  const openPrintWindow = (html: string) => {
    const popup = window.open("", "_blank");
    if (!popup) {
      setError("Enable pop-ups to print invoice.");
      return;
    }
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    popup.print();
  };

  const handlePrintOrder = async (row: Record<string, unknown>) => {
    const session = getAuthSession();
    if (!session?.accessToken) {
      router.replace("/signin");
      return;
    }

    const invoiceId = getField(row, ["invoiceId", "invoice_id", "saleOrderId", "sale_order_id", "id"], "");
    if (!invoiceId) {
      setError("Invoice ID is missing for this order.");
      return;
    }

    setPrintingOrderId(invoiceId);
    setError("");
    try {
      const [template, fullOrder] = await Promise.all([
        loadPrintTemplate(session.accessToken, "BILL"),
        fetchOrderByInvoiceId(session.accessToken, invoiceId),
      ]);

      if (!template.templateHtml.trim()) {
        throw new Error("No BILL template has been saved. Configure a BILL template in Print Settings before printing.");
      }

      const order = fullOrder ?? row;
      const items = resolveItems(order);
      const receiptData = {
        invoiceNumber: getField(order, ["invoiceNo", "invoice_no", "invoiceId", "invoice_id", "saleOrderId", "sale_order_id", "id"], invoiceId),
        invoiceNo: getField(order, ["invoiceNo", "invoice_no", "invoiceId", "invoice_id", "saleOrderId", "sale_order_id", "id"], invoiceId),
        cashierName: resolvePersonName(order, "receivedBy"),
        orderType: resolveOrderType(order),
        tableName: getField(order, ["tableName", "table"], "") || undefined,
        createdAt: getField(order, ["createdAt", "invoiceDate", "date"], new Date().toISOString()),
        customerName: resolveCustomer(order) || undefined,
        items: items.map((item, index) => {
          const quantity = Math.max(1, toNumber(item.qty ?? item.quantity ?? 1));
          const unitPrice = toNumber(item.price ?? item.unitPrice ?? item.unit_price ?? item.sellingPrice);
          return {
            id: getField(item, ["orderLineId", "lineId", "id", "itemId"], `line-${index + 1}`),
            name: getField(item, ["menuItemName", "itemName", "name", "productName", "title"], `Item ${index + 1}`),
            quantity,
            unitPrice,
            totalPrice: toNumber(item.netAmount ?? item.netTotal ?? item.total ?? item.amount ?? quantity * unitPrice),
          };
        }),
        subtotal: toNumber(order.subtotal ?? order.subTotal ?? order.billSubtotal ?? order.billTotal),
        discount: toNumber(order.billDiscountValue ?? order.discount ?? order.billDiscount ?? order.bill_discount),
        tax: toNumber(order.vatAmount ?? order.vat),
        total: toNumber(order.totalAmount ?? order.netAmount ?? order.grandTotal),
      };

      const persistedSettings = readPersistedPrintSettings();
      openPrintWindow(renderBillTemplatePreview(template.templateHtml, persistedSettings.receipt, receiptData));
    } catch (printError) {
      setError(printError instanceof Error ? printError.message : "Failed to print selected order.");
    } finally {
      setPrintingOrderId("");
    }
  };

  // Page is clamped via effectivePage; reset on user interactions instead of inside effects.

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
                onChange={(event) => {
                  setSortOption(event.target.value as SalesSortOption);
                  setPage(1);
                }}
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
        <div className="border-b border-gray-200 p-4 dark:border-gray-800">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">Sales Orders</h2>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {activeRole === "cashier"
                  ? "Showing current account orders from your active register session."
                  : "Showing all sales orders for restaurant administration."}
              </p>
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400">{sorted.length} order(s)</p>
          </div>
          <Label htmlFor="sales-summary-search" className="mt-3 block text-xs font-medium text-gray-600 dark:text-gray-400">
            Search orders
          </Label>
          <Input
            id="sales-summary-search"
            type="text"
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Invoice ID, type, payment status, amounts, remarks..."
            className="mt-1.5 h-10! md:max-w-lg"
          />
        </div>

        <div className="p-4">
          <AdminTableFrame>
            <Table className="min-w-300 divide-y divide-gray-200 dark:divide-gray-700">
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
                      {activeRole === "cashier" ? "Loading current account orders..." : "Loading sales..."}
                    </TableCell>
                  </TableRow>
                ) : salesRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400">
                      {activeRole === "cashier" ? "No current account orders found." : "No sales found."}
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
                    const printOrderId = getField(row, ["invoiceId", "invoice_id", "saleOrderId", "sale_order_id", "id"], "");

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
                              title={printingOrderId === printOrderId ? "Printing invoice..." : "Print invoice"}
                              disabled={!printOrderId || printingOrderId === printOrderId}
                              onClick={() => void handlePrintOrder(row)}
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
