"use client";

import { AdminTableFrame } from "@/components/admin/AdminTable";
import AppLoader from "@/components/common/AppLoader";
import Button from "@/components/ui/button/Button";
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from "@/lib/auth";
import { listCustomerCredits, listCustomers, listCustomerSales } from "@/lib/customers";
import { formatDateTimeForDisplay } from "@/lib/format";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

type CustomerDetailsClientProps = {
  customerId: string;
};

const getValue = (record: Record<string, unknown>, keys: string[], fallback = "—") => {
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

export default function CustomerDetailsClient({ customerId }: CustomerDetailsClientProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [customerName, setCustomerName] = useState("Customer");
  const [customerPhone, setCustomerPhone] = useState("—");
  const [salesRows, setSalesRows] = useState<Array<Record<string, unknown>>>([]);
  const [creditRows, setCreditRows] = useState<Array<Record<string, unknown>>>([]);

  useEffect(() => {
    const loadCustomerDetails = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace("/signin");
        return;
      }
      if (session.user.role !== "admin" && session.user.role !== "cashier") {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }

      setIsLoading(true);
      setError("");
      try {
        const decodedId = decodeURIComponent(customerId);
        const [customers, sales, credits] = await Promise.all([
          listCustomers(session.accessToken),
          listCustomerSales(session.accessToken, decodedId),
          listCustomerCredits(session.accessToken, decodedId),
        ]);

        const selected = customers.find((customer) => customer.id === decodedId);
        if (selected) {
          const row = selected as Record<string, unknown>;
          setCustomerName(getValue(row, ["name", "customerName"], "Customer"));
          setCustomerPhone(getValue(row, ["mobileNumber", "phone", "contactNumber", "mobile"], "—"));
        } else {
          setCustomerName("Customer");
          setCustomerPhone("—");
        }

        setSalesRows(sales as Array<Record<string, unknown>>);
        setCreditRows(credits as Array<Record<string, unknown>>);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load customer details.");
      } finally {
        setIsLoading(false);
      }
    };

    void loadCustomerDetails();
  }, [customerId, router]);

  const salesTotal = useMemo(
    () =>
      salesRows.reduce(
        (sum, row) =>
          sum +
          toNumber(
            row.invoiceAmount ??
              row.total ??
              row.totalAmount ??
              row.invoice_total ??
              row.grandTotal
          ),
        0
      ),
    [salesRows]
  );

  if (isLoading) {
    return <AppLoader message="Loading customer details..." />;
  }

  return (
    <div className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">Customer Details</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {customerName} ({customerPhone})
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => router.push("/manage-customers")}>
          Back
        </Button>
      </div>

      {error ? (
        <div className="rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          {error}
        </div>
      ) : null}

      <section className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
        <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">Sales</h2>
        <AdminTableFrame>
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <th className="px-3 py-3">Invoice No</th>
                <th className="px-3 py-3">Invoice Date</th>
                <th className="px-3 py-3 text-right">Invoice Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {salesRows.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400">
                    No sales history found for this customer.
                  </td>
                </tr>
              ) : (
                salesRows.map((sale, idx) => (
                  <tr key={`${getValue(sale, ["id", "invoiceId", "saleOrderId"], `sale-${idx + 1}`)}-${idx}`}>
                    <td className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                      {getValue(sale, ["invoiceNo", "invoice_no", "invoiceId", "id", "saleOrderId"])}
                    </td>
                    <td className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                      {formatDateTimeForDisplay(
                        getValue(sale, ["invoiceDate", "invoice_date", "date", "createdAt"], "")
                      )}
                    </td>
                    <td className="px-3 py-3 text-right text-sm text-gray-700 dark:text-gray-200">
                      {toNumber(
                        sale.invoiceAmount ??
                          sale.total ??
                          sale.totalAmount ??
                          sale.invoice_total ??
                          sale.grandTotal
                      ).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </AdminTableFrame>
        {salesRows.length > 0 ? (
          <div className="flex justify-end">
            <p className="text-sm font-semibold text-gray-800 dark:text-white/90">
              Total Sales:{" "}
              {salesTotal.toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </p>
          </div>
        ) : null}
      </section>

      <section className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
        <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">Credit Settlements</h2>
        <AdminTableFrame>
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <th className="px-3 py-3">Invoice No</th>
                <th className="px-3 py-3 text-right">Outstanding</th>
                <th className="px-3 py-3">Due Date</th>
                <th className="px-3 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {creditRows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400">
                    No credit settlement history found for this customer.
                  </td>
                </tr>
              ) : (
                creditRows.map((credit, idx) => (
                  <tr key={`${getValue(credit, ["id", "invoiceId"], `credit-${idx + 1}`)}-${idx}`}>
                    <td className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                      {getValue(credit, ["invoiceNo", "invoice_no", "invoiceId", "id"])}
                    </td>
                    <td className="px-3 py-3 text-right text-sm text-gray-700 dark:text-gray-200">
                      {toNumber(
                        credit.outstanding ??
                          credit.outstandingAmount ??
                          credit.outstanding_amount ??
                          credit.remainingBalance ??
                          credit.remaining_balance ??
                          credit.dueAmount ??
                          credit.due_amount
                      ).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                      {formatDateTimeForDisplay(getValue(credit, ["dueDate", "due_date", "createdAt"], ""))}
                    </td>
                    <td className="px-3 py-3 text-sm">
                      <span className="inline-flex rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700 dark:bg-gray-800 dark:text-gray-300">
                        {getValue(credit, ["status", "paymentStatus", "payment_status"], "Pending")}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </AdminTableFrame>
      </section>
    </div>
  );
}

