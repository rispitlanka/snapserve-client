"use client";

import { AdminTableFrame, Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/admin/AdminTable";
import AppLoader from "@/components/common/AppLoader";
import ClientTablePagination from "@/components/common/ClientTablePagination";
import Input from "@/components/form/input/InputField";
import { AUTH_API_BASE_URL, ROLE_DASHBOARD_ROUTE, getAuthSession } from "@/lib/auth";
import { formatDateTimeForDisplay } from "@/lib/format";
import { useClientPagedSlice } from "@/lib/pagination/clientPaging";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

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

const formatMoney = (value: unknown) =>
  toNumber(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type SalesSortOption = "recent" | "oldest" | "amount_high" | "amount_low" | "customer";

export default function SalesSummaryClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [salesRows, setSalesRows] = useState<Array<Record<string, unknown>>>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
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
      if (session.user.role !== "admin") {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }
      setSessionReady(true);
      setIsLoading(true);
      setError("");
      try {
        const payload = await fetchFirstWorkingJson(session.accessToken, [
          "/sales/orders",
          "/orders",
          "/orders?limit=500",
          "/reports/orders",
          "/reports/sales",
        ]);
        setSalesRows(getList(payload));
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Failed to load sales.");
      } finally {
        setIsLoading(false);
      }
    };
    void initialize();
  }, [router]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return salesRows;
    return salesRows.filter((row) => {
      const text = [
        getField(row, ["invoiceNo", "invoice_no", "refNo", "ref_no", "id", "saleOrderId"]),
        getField(row, ["customerName", "customer", "customer_name", "customerFullName", "name"]),
        getField(row, ["paymentMethod", "payment_method"]),
        getField(row, ["paymentStatus", "payment_status", "status"]),
        getField(row, ["createdAt", "created_at", "orderDate", "date"]),
        String(
          toNumber(row.invoiceAmount ?? row.total ?? row.totalAmount ?? row.invoice_total ?? row.grandTotal)
        ),
      ]
        .join(" ")
        .toLowerCase();
      return text.includes(q);
    });
  }, [salesRows, searchQuery]);

  const sorted = useMemo(() => {
    const list = [...filtered];
    const rowTs = (r: Record<string, unknown>) => {
      const value = getField(r, ["createdAt", "created_at", "orderDate", "date"], "");
      const parsed = Date.parse(value);
      return Number.isFinite(parsed) ? parsed : 0;
    };
    const rowAmount = (r: Record<string, unknown>) =>
      toNumber(r.invoiceAmount ?? r.total ?? r.totalAmount ?? r.invoice_total ?? r.grandTotal);
    if (sortOption === "recent") list.sort((a, b) => rowTs(b) - rowTs(a));
    else if (sortOption === "oldest") list.sort((a, b) => rowTs(a) - rowTs(b));
    else if (sortOption === "amount_high") list.sort((a, b) => rowAmount(b) - rowAmount(a));
    else if (sortOption === "amount_low") list.sort((a, b) => rowAmount(a) - rowAmount(b));
    else {
      list.sort((a, b) =>
        getField(a, ["customerName", "customer", "customer_name", "customerFullName", "name"]).localeCompare(
          getField(b, ["customerName", "customer", "customer_name", "customerFullName", "name"]),
          undefined,
          { sensitivity: "base" }
        )
      );
    }
    return list;
  }, [filtered, sortOption]);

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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">Sales Summary</h1>
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-gray-400">Sort</span>
          <select
            id="sales-summary-sort"
            value={sortOption}
            onChange={(event) => setSortOption(event.target.value as SalesSortOption)}
            className="h-10 min-w-48 rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
          >
            <option value="recent">Date (newest first)</option>
            <option value="oldest">Date (oldest first)</option>
            <option value="customer">Customer (A-Z)</option>
            <option value="amount_high">Amount (high to low)</option>
            <option value="amount_low">Amount (low to high)</option>
          </select>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          {error}
        </div>
      ) : null}

      {!isLoading && salesRows.length > 0 ? (
        <Input
          id="sales-summary-search"
          type="text"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Search invoice, customer, payment, status, amount..."
          className="h-10! md:max-w-sm"
        />
      ) : null}

      <AdminTableFrame>
        <Table className="divide-y divide-gray-200 dark:divide-gray-700">
          <TableHeader>
            <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
              <TableCell isHeader className="px-3 py-3">Invoice No</TableCell>
              <TableCell isHeader className="px-3 py-3">Date</TableCell>
              <TableCell isHeader className="px-3 py-3">Customer</TableCell>
              <TableCell isHeader className="px-3 py-3">Payment</TableCell>
              <TableCell isHeader className="px-3 py-3">Status</TableCell>
              <TableCell isHeader className="px-3 py-3 text-right">Amount</TableCell>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400">
                  Loading sales...
                </TableCell>
              </TableRow>
            ) : salesRows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400">
                  No sales found.
                </TableCell>
              </TableRow>
            ) : sorted.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400">
                  No sales match your search.
                </TableCell>
              </TableRow>
            ) : (
              paged.slice.map((row, idx) => {
                const id = getField(row, ["invoiceId", "saleOrderId", "id"], "");
                return (
                  <TableRow
                    key={`${id || "sale"}-${idx}`}
                    className={id ? "cursor-pointer hover:bg-gray-50/70 dark:hover:bg-white/5" : ""}
                    onClick={id ? () => router.push(`/manage-sales/${encodeURIComponent(id)}`) : undefined}
                  >
                    <TableCell className="px-3 py-3 text-sm text-brand-600 dark:text-brand-400">
                      {getField(row, ["invoiceNo", "invoice_no", "refNo", "ref_no", "invoiceId", "id"])}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                      {formatDateTimeForDisplay(
                        getField(row, ["createdAt", "created_at", "orderDate", "date"], "")
                      )}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                      {getField(row, ["customerName", "customer", "customer_name", "customerFullName", "name"])}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                      {getField(row, ["paymentMethod", "payment_method"])}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                      {getField(row, ["paymentStatus", "payment_status", "status"])}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-right text-sm text-gray-800 dark:text-gray-100">
                      {formatMoney(
                        row.invoiceAmount ?? row.total ?? row.totalAmount ?? row.invoice_total ?? row.grandTotal
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </AdminTableFrame>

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
