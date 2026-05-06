"use client";

import { AdminTableFrame, Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/admin/AdminTable";
import AppLoader from "@/components/common/AppLoader";
import Button from "@/components/ui/button/Button";
import { ROLE_DASHBOARD_ROUTE, getAuthSession } from "@/lib/auth";
import { listPurchases } from "@/lib/purchases";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

type PurchaseItemsViewClientProps = {
  purchaseId: string;
};

type PurchaseLine = {
  id: string;
  name: string;
  purchasePrice: number;
  sellingPrice: number;
  qty: number;
  total: number;
};

const getList = (raw: unknown): Array<Record<string, unknown>> => {
  if (Array.isArray(raw)) return raw as Array<Record<string, unknown>>;
  if (!raw || typeof raw !== "object") return [];
  const body = raw as Record<string, unknown>;
  const candidates = [body.data, body.items, body.results, body.lines, body.lineItems];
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

export default function PurchaseItemsViewClient({ purchaseId }: PurchaseItemsViewClientProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("—");
  const [outstandingAmount, setOutstandingAmount] = useState<number | null>(null);
  const [lines, setLines] = useState<PurchaseLine[]>([]);

  useEffect(() => {
    const loadPurchase = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace("/signin");
        return;
      }
      if (session.user.role !== "admin") {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }

      setIsLoading(true);
      setError("");
      try {
        const purchases = await listPurchases(session.accessToken);
        const target = purchases.find((purchase) => purchase.id === decodeURIComponent(purchaseId));
        if (!target) {
          setError("Purchase record not found.");
          setLines([]);
          return;
        }

        const row = target as Record<string, unknown>;
        setReference(getField(row, ["refNo", "ref_no", "reference"]));
        setOutstandingAmount(
          toNumber(
            row.outstanding ??
              row.outstandingAmount ??
              row.outstanding_amount ??
              row.remainingBalance ??
              row.remaining_balance ??
              row.balance ??
              row.dueAmount ??
              row.due_amount ??
              row.creditOutstanding ??
              row.credit_outstanding
          )
        );
        const lineRows = getList(row.items ?? row.lines ?? row.lineItems ?? row.orderItems);
        const mapped = lineRows.map((line, index) => {
          const lineId = getField(
            line,
            ["inventoryItemId", "inventory_item_id", "itemId", "item_id", "id"],
            `line-${index + 1}`
          );
          const itemName = getField(line, ["itemName", "item_name", "name", "productName"], "—");
          const purchasePrice = toNumber(
            line.purchasePrice ?? line.purchase_price ?? line.unitPrice ?? line.unit_price ?? line.costPrice
          );
          const sellingPrice = toNumber(
            line.sellingPrice ?? line.selling_price ?? line.retailPrice ?? line.retail_price
          );
          const qty = toNumber(line.quantity ?? line.qty ?? line.count ?? line.units);
          const total = toNumber(line.total ?? line.lineTotal ?? line.line_total) || purchasePrice * qty;
          return {
            id: lineId,
            name: itemName,
            purchasePrice,
            sellingPrice,
            qty,
            total,
          };
        });
        setLines(mapped);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load purchase items.");
      } finally {
        setIsLoading(false);
      }
    };

    void loadPurchase();
  }, [purchaseId, router]);

  const formattedTotal = useMemo(
    () => lines.reduce((sum, item) => sum + item.total, 0),
    [lines]
  );

  if (isLoading) {
    return <AppLoader message="Loading purchase items..." />;
  }

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">View Purchase Items</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Reference: {reference}</p>
        </div>
        <div className="flex items-center gap-2">
          {outstandingAmount != null && outstandingAmount > 0 ? (
            <Button
              type="button"
              size="sm"
              onClick={() =>
                router.push(
                  `/manage-purchases/settlement?purchaseId=${encodeURIComponent(decodeURIComponent(purchaseId))}`
                )
              }
            >
              Make Settlement
            </Button>
          ) : null}
          <Button type="button" variant="outline" size="sm" onClick={() => router.push("/manage-purchases/summary")}>
            Back to Summary
          </Button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          {error}
        </div>
      ) : null}

      <AdminTableFrame>
        <Table className="divide-y divide-gray-200 dark:divide-gray-700">
          <TableHeader>
            <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
              <TableCell isHeader className="px-3 py-3">#</TableCell>
              <TableCell isHeader className="px-3 py-3">Item Name</TableCell>
              <TableCell isHeader className="px-3 py-3 text-right">Purchase price</TableCell>
              <TableCell isHeader className="px-3 py-3 text-right">Selling price</TableCell>
              <TableCell isHeader className="px-3 py-3 text-right">Quantity</TableCell>
              <TableCell isHeader className="px-3 py-3 text-right">Total Cost</TableCell>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
            {lines.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400">
                  No purchase items found for this record.
                </TableCell>
              </TableRow>
            ) : (
              lines.map((line, index) => (
                <TableRow key={`${line.id}-${index}`}>
                  <TableCell className="px-3 py-3 text-sm text-gray-700 dark:text-gray-300">{index + 1}</TableCell>
                  <TableCell className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">{line.name}</TableCell>
                  <TableCell className="px-3 py-3 text-right text-sm text-gray-700 dark:text-gray-300">
                    {line.purchasePrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </TableCell>
                  <TableCell className="px-3 py-3 text-right text-sm text-gray-700 dark:text-gray-300">
                    {line.sellingPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </TableCell>
                  <TableCell className="px-3 py-3 text-right text-sm text-gray-700 dark:text-gray-300">
                    {line.qty.toLocaleString()}
                  </TableCell>
                  <TableCell className="px-3 py-3 text-right text-sm font-medium text-gray-800 dark:text-gray-100">
                    {line.total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </AdminTableFrame>

      {lines.length > 0 ? (
        <div className="flex justify-end">
          <p className="text-sm font-semibold text-gray-800 dark:text-white/90">
            Total Cost:{" "}
            {formattedTotal.toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </p>
        </div>
      ) : null}
    </section>
  );
}

