"use client";

import { AdminTableFrame, AdminTableSection } from "@/components/admin/AdminTable";
import AppLoader from "@/components/common/AppLoader";
import ClientTablePagination from "@/components/common/ClientTablePagination";
import Label from "@/components/form/Label";
import Input from "@/components/form/input/InputField";
import Button from "@/components/ui/button/Button";
import { Modal } from "@/components/ui/modal";
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from "@/lib/auth";
import {
  listCustomerCredits,
  listCustomers,
  type CustomerCredit,
} from "@/lib/customers";
import { useClientPagedSlice } from "@/lib/pagination/clientPaging";
import { settleOrderCredit } from "@/lib/sales/api";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";

const SETTLEMENT_METHODS = ["CASH", "CARD", "BANK_TRANSFER"] as const;

const selectClass =
  "h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";

type CreditSettlementRow = {
  id: string;
  customerId: string;
  customerName: string;
  credit: CustomerCredit;
};

const getValue = (record: Record<string, unknown>, keys: string[]) => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return "";
};

const toNumber = (value: unknown): number => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
};

const getCreditOutstanding = (credit: CustomerCredit | Record<string, unknown>): number =>
  toNumber(
    (credit as Record<string, unknown>).creditOutstanding ??
      (credit as Record<string, unknown>).outstanding ??
      (credit as Record<string, unknown>).outstandingAmount ??
      (credit as Record<string, unknown>).remainingBalance ??
      (credit as Record<string, unknown>).balance
  );

const resolveCreditOrderId = (credit: CustomerCredit | Record<string, unknown>): string =>
  getValue(credit as Record<string, unknown>, [
    "orderId",
    "order_id",
    "saleOrderId",
    "sale_order_id",
    "id",
    "invoiceId",
    "invoice_id",
  ]);

const getInvoiceLabel = (credit: CustomerCredit | Record<string, unknown>) =>
  getValue(credit as Record<string, unknown>, ["invoiceId", "invoiceNo", "invoice", "refNo"]) || "-";

export default function CustomerCreditSettlementClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [creditRows, setCreditRows] = useState<CreditSettlementRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"recent" | "customer" | "outstanding_high">("recent");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [isSettleModalOpen, setIsSettleModalOpen] = useState(false);
  const [settlingRow, setSettlingRow] = useState<CreditSettlementRow | null>(null);
  const [settlementAmount, setSettlementAmount] = useState("");
  const [settlementMethod, setSettlementMethod] = useState<string>("CASH");
  const [submittingSettlement, setSubmittingSettlement] = useState(false);

  const loadOutstandingCredits = useCallback(async () => {
    const session = getAuthSession();
    if (!session) return [];

    const customers = await listCustomers(session.accessToken);
    const rows = await Promise.all(
      customers.map(async (customer) => {
        const customerRecord = customer as Record<string, unknown>;
        const customerName = getValue(customerRecord, ["name", "customerName"]) || customer.id;
        try {
          const credits = await listCustomerCredits(session.accessToken, customer.id);
          return credits.map((credit) => ({
            id: `${customer.id}-${credit.id}`,
            customerId: customer.id,
            customerName,
            credit,
          }));
        } catch {
          return [] as CreditSettlementRow[];
        }
      })
    );

    return rows.flat();
  }, []);

  useEffect(() => {
    const initialize = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace("/signin");
        return;
      }

      if (session.user.role !== "cashier" && session.user.role !== "admin") {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }

      setSessionReady(true);
      setIsLoading(true);
      try {
        const rows = await loadOutstandingCredits();
        setCreditRows(rows);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to load outstanding credits.");
      } finally {
        setIsLoading(false);
      }
    };

    void initialize();
  }, [loadOutstandingCredits, router]);

  const resetSettlementForm = useCallback(() => {
    setSettlingRow(null);
    setSettlementAmount("");
    setSettlementMethod("CASH");
  }, []);

  const closeSettleModal = useCallback(() => {
    setIsSettleModalOpen(false);
    resetSettlementForm();
  }, [resetSettlementForm]);

  const openSettleModal = useCallback((row: CreditSettlementRow) => {
    const outstanding = getCreditOutstanding(row.credit);
    setSettlingRow(row);
    setSettlementAmount(outstanding > 0 ? String(outstanding) : "");
    setSettlementMethod("CASH");
    setIsSettleModalOpen(true);
  }, []);

  const filteredSortedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = creditRows.filter((entry) => {
      const creditRecord = entry.credit as Record<string, unknown>;
      const searchable = [
        entry.customerName,
        getInvoiceLabel(entry.credit),
        getCreditOutstanding(entry.credit),
        getValue(creditRecord, ["lastSettlementAt", "dueDate", "createdAt", "created_at"]),
      ]
        .join(" ")
        .toLowerCase();
      return !q || searchable.includes(q);
    });

    const sorted = [...filtered];
    if (sortBy === "customer") {
      sorted.sort((a, b) => a.customerName.localeCompare(b.customerName));
    } else if (sortBy === "outstanding_high") {
      sorted.sort((a, b) => getCreditOutstanding(b.credit) - getCreditOutstanding(a.credit));
    } else {
      sorted.sort((a, b) => {
        const aDate = new Date(
          getValue(a.credit as Record<string, unknown>, [
            "lastSettlementAt",
            "dueDate",
            "updatedAt",
            "updated_at",
            "createdAt",
            "created_at",
          ]) || 0
        ).getTime();
        const bDate = new Date(
          getValue(b.credit as Record<string, unknown>, [
            "lastSettlementAt",
            "dueDate",
            "updatedAt",
            "updated_at",
            "createdAt",
            "created_at",
          ]) || 0
        ).getTime();
        return bDate - aDate;
      });
    }

    return sorted;
  }, [creditRows, searchQuery, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredSortedRows.length / pageSize));
  const effectivePage = Math.min(Math.max(1, page), totalPages);
  const pagedRows = useClientPagedSlice(filteredSortedRows, effectivePage, pageSize);

  const selectedCreditOutstanding = settlingRow ? getCreditOutstanding(settlingRow.credit) : null;

  const handleSettlement = async (event: React.FormEvent) => {
    event.preventDefault();

    const session = getAuthSession();
    if (!session || !settlingRow) {
      toast.error("Select a credit invoice to settle.");
      return;
    }

    const orderId = resolveCreditOrderId(settlingRow.credit);
    if (!orderId) {
      toast.error("Missing order id for this credit invoice.");
      return;
    }

    const amount = Number(settlementAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("Enter a valid settlement amount.");
      return;
    }

    if (selectedCreditOutstanding != null && amount > selectedCreditOutstanding) {
      toast.error(`Amount exceeds outstanding balance (${selectedCreditOutstanding}).`);
      return;
    }

    setSubmittingSettlement(true);
    try {
      await settleOrderCredit(session.accessToken, orderId, {
        amount,
        method: settlementMethod.trim() || "CASH",
      });
      toast.success("Credit settlement recorded.");
      closeSettleModal();
      const rows = await loadOutstandingCredits();
      setCreditRows(rows);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to settle credit.");
    } finally {
      setSubmittingSettlement(false);
    }
  };

  if (!sessionReady) {
    return <AppLoader message="Loading credit settlement..." />;
  }

  return (
    <div className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">Customer Credit Settlement</h1>
        <div className="flex items-center gap-2 sm:justify-end">
          <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-gray-400">Sort</span>
          <select
            id="credit-sort"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as "recent" | "customer" | "outstanding_high");
              setPage(1);
            }}
            className="h-11 min-w-44 rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
          >
            <option value="recent">Recent</option>
            <option value="customer">Customer</option>
            <option value="outstanding_high">Outstanding (high to low)</option>
          </select>
        </div>
      </div>

      <AdminTableSection>
        <Input
          type="text"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setPage(1);
          }}
          placeholder="Search invoice or outstanding amount..."
          className="h-10! md:max-w-sm"
        />

        <AdminTableFrame>
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <th className="px-3 py-3">Invoice</th>
                <th className="px-3 py-3">Outstanding</th>
                <th className="px-3 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {isLoading ? (
                <tr>
                  <td colSpan={3} className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400">
                    Loading outstanding credits...
                  </td>
                </tr>
              ) : filteredSortedRows.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400">
                    {creditRows.length === 0
                      ? "No outstanding credit invoices found."
                      : "No invoices match your search."}
                  </td>
                </tr>
              ) : (
                pagedRows.slice.map((entry) => {
                  const outstanding = getCreditOutstanding(entry.credit);
                  return (
                    <tr key={entry.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                      <td className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                        {getInvoiceLabel(entry.credit)}
                      </td>
                      <td className="px-3 py-3 text-sm font-medium text-amber-700 dark:text-amber-300">
                        {outstanding.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openSettleModal(entry)}
                          className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                        >
                          Settle
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </AdminTableFrame>

        {!isLoading ? (
          <ClientTablePagination
            page={pagedRows.safePage}
            totalPages={pagedRows.totalPages}
            totalItems={pagedRows.total}
            pageSize={pageSize}
            rangeFrom={pagedRows.rangeFrom}
            rangeTo={pagedRows.rangeTo}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            disabled={isLoading}
          />
        ) : null}
      </AdminTableSection>

      <Modal isOpen={isSettleModalOpen && settlingRow !== null} onClose={closeSettleModal} className="max-w-lg p-4 sm:p-6">
        <form className="space-y-5" onSubmit={handleSettlement}>
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">Record settlement</h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {settlingRow?.customerName} · Invoice {settlingRow ? getInvoiceLabel(settlingRow.credit) : "-"}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="credit-settle-outstanding">Outstanding</Label>
              <Input
                id="credit-settle-outstanding"
                type="text"
                readOnly
                value={
                  selectedCreditOutstanding != null
                    ? selectedCreditOutstanding.toLocaleString(undefined, {
                        minimumFractionDigits: 0,
                        maximumFractionDigits: 2,
                      })
                    : ""
                }
                className="h-11! border-brand-300 bg-brand-50 font-semibold text-brand-700 dark:border-brand-700 dark:bg-brand-500/10 dark:text-brand-300"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="credit-settle-amount">Amount</Label>
              <Input
                id="credit-settle-amount"
                type="number"
                min="0"
                max={selectedCreditOutstanding != null ? String(selectedCreditOutstanding) : undefined}
                step={0.01}
                value={settlementAmount}
                onChange={(event) => setSettlementAmount(event.target.value)}
                placeholder="0"
                required
              />
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor="credit-settle-method">Method</Label>
              <select
                id="credit-settle-method"
                value={settlementMethod}
                onChange={(event) => setSettlementMethod(event.target.value)}
                className={selectClass}
              >
                {SETTLEMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {method}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={closeSettleModal}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={submittingSettlement}>
              {submittingSettlement ? "Saving..." : "Record settlement"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
