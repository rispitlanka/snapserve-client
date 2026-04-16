"use client";

import { AdminTableFrame, Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/admin/AdminTable";
import AppLoader from "@/components/common/AppLoader";
import Button from "@/components/ui/button/Button";
import { AUTH_API_BASE_URL, ROLE_DASHBOARD_ROUTE, getAuthSession } from "@/lib/auth";
import { formatDateTimeForDisplay } from "@/lib/format";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

type SalesOrderDetailsClientProps = {
  invoiceId: string;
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

const getList = (raw: unknown): Array<Record<string, unknown>> => {
  if (Array.isArray(raw)) return raw as Array<Record<string, unknown>>;
  if (!raw || typeof raw !== "object") return [];
  const body = raw as Record<string, unknown>;
  const candidates = [body.data, body.items, body.results, body.orders, body.sales];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate as Array<Record<string, unknown>>;
  }
  return [];
};

const getObject = (raw: unknown): Record<string, unknown> | null => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const body = raw as Record<string, unknown>;
  const nested = body.data;
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as Record<string, unknown>;
  }
  return body;
};

const fetchFirstWorkingJson = async (token: string, paths: string[]): Promise<unknown | null> => {
  for (const path of paths) {
    try {
      const response = await fetch(`${AUTH_API_BASE_URL}${path}`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        credentials: "omit",
      });
      if (!response.ok) continue;
      return (await response.json()) as unknown;
    } catch {
      // Try next endpoint.
    }
  }
  return null;
};

const resolveItems = (order: Record<string, unknown>): Array<Record<string, unknown>> => {
  const directCandidates = [
    order.items,
    order.orderItems,
    order.order_items,
    order.invoiceItems,
    order.invoice_items,
    order.lines,
    order.lineItems,
    order.line_items,
  ];
  for (const candidate of directCandidates) {
    if (Array.isArray(candidate)) return candidate as Array<Record<string, unknown>>;
  }
  if (order.details && typeof order.details === "object" && !Array.isArray(order.details)) {
    const nested = order.details as Record<string, unknown>;
    return resolveItems(nested);
  }
  return [];
};

export default function SalesOrderDetailsClient({ invoiceId }: SalesOrderDetailsClientProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [orderRow, setOrderRow] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    const load = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace("/signin");
        return;
      }
      if (session.user.role !== "admin") {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }

      const decodedId = decodeURIComponent(invoiceId);
      setIsLoading(true);
      setError("");
      try {
        const direct = await fetchFirstWorkingJson(session.accessToken, [
          `/sales/orders/${encodeURIComponent(decodedId)}`,
          `/orders/${encodeURIComponent(decodedId)}`,
          `/reports/sales/${encodeURIComponent(decodedId)}`,
        ]);
        const directObj = getObject(direct);
        if (directObj) {
          setOrderRow(directObj);
          return;
        }

        const payload = await fetchFirstWorkingJson(session.accessToken, [
          "/sales/orders",
          "/orders",
          "/orders?limit=500",
          "/reports/orders",
          "/reports/sales",
        ]);
        const list = getList(payload);
        const found =
          list.find((row) =>
            [getField(row, ["invoiceId"], ""), getField(row, ["saleOrderId"], ""), getField(row, ["id"], "")]
              .filter(Boolean)
              .includes(decodedId)
          ) ?? null;
        if (!found) {
          setError("Sales order not found.");
          setOrderRow(null);
          return;
        }
        setOrderRow(found);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Failed to load sales order details.");
      } finally {
        setIsLoading(false);
      }
    };
    void load();
  }, [invoiceId, router]);

  const itemRows = useMemo(() => (orderRow ? resolveItems(orderRow) : []), [orderRow]);

  const computedItemsTotal = useMemo(
    () =>
      itemRows.reduce(
        (sum, row) =>
          sum +
          toNumber(
            row.total ?? row.netTotal ?? row.amount ?? toNumber(row.qty ?? row.quantity) * toNumber(row.price)
          ),
        0
      ),
    [itemRows]
  );

  if (isLoading) return <AppLoader message="Loading sales order details..." />;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">Order Details</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Invoice:{" "}
            {orderRow
              ? getField(orderRow, ["invoiceNo", "invoice_no", "refNo", "ref_no", "invoiceId", "saleOrderId", "id"])
              : decodeURIComponent(invoiceId)}
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => router.push("/manage-sales")}>
          Back
        </Button>
      </div>

      {error ? (
        <div className="rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <section className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
          <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">Items</h2>
          <AdminTableFrame>
            <Table className="divide-y divide-gray-200 dark:divide-gray-700">
              <TableHeader>
                <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  <TableCell isHeader className="px-3 py-3">Item</TableCell>
                  <TableCell isHeader className="px-3 py-3 text-right">Qty</TableCell>
                  <TableCell isHeader className="px-3 py-3 text-right">Price</TableCell>
                  <TableCell isHeader className="px-3 py-3 text-right">Total</TableCell>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                {itemRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400">
                      No line items available for this order.
                    </TableCell>
                  </TableRow>
                ) : (
                  itemRows.map((row, index) => (
                    <TableRow key={`${getField(row, ["id", "itemId"], `item-${index + 1}`)}-${index}`}>
                      <TableCell className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                        {getField(row, ["itemName", "name", "productName", "title"])}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right text-sm text-gray-600 dark:text-gray-300">
                        {formatMoney(row.qty ?? row.quantity ?? 0)}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right text-sm text-gray-600 dark:text-gray-300">
                        {formatMoney(row.price ?? row.unitPrice ?? row.unit_price ?? row.sellingPrice)}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right text-sm text-gray-800 dark:text-gray-100">
                        {formatMoney(
                          row.total ??
                            row.netTotal ??
                            row.amount ??
                            toNumber(row.qty ?? row.quantity) * toNumber(row.price)
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </AdminTableFrame>
        </section>

        <section className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
          <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">Summary</h2>
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700">
              <span className="text-gray-500 dark:text-gray-400">Customer</span>
              <span className="font-medium text-gray-800 dark:text-gray-100">
                {orderRow
                  ? getField(orderRow, ["customerName", "customer", "customer_name", "customerFullName", "name"])
                  : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700">
              <span className="text-gray-500 dark:text-gray-400">Created At</span>
              <span className="font-medium text-gray-800 dark:text-gray-100">
                {orderRow
                  ? formatDateTimeForDisplay(getField(orderRow, ["createdAt", "created_at", "orderDate", "date"], ""))
                  : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700">
              <span className="text-gray-500 dark:text-gray-400">Payment Method</span>
              <span className="font-medium text-gray-800 dark:text-gray-100">
                {orderRow ? getField(orderRow, ["paymentMethod", "payment_method"]) : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700">
              <span className="text-gray-500 dark:text-gray-400">Payment Status</span>
              <span className="font-medium text-gray-800 dark:text-gray-100">
                {orderRow ? getField(orderRow, ["paymentStatus", "payment_status", "status"]) : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700">
              <span className="text-gray-500 dark:text-gray-400">Invoice Total</span>
              <span className="font-semibold text-gray-800 dark:text-gray-100">
                {formatMoney(
                  orderRow?.invoiceAmount ??
                    orderRow?.total ??
                    orderRow?.totalAmount ??
                    orderRow?.invoice_total ??
                    orderRow?.grandTotal ??
                    computedItemsTotal
                )}
              </span>
            </div>
          </div>
        </section>
      </div>
    </section>
  );
}
