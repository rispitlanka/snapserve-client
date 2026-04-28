"use client";

import { AdminTableFrame, Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/admin/AdminTable";
import AppLoader from "@/components/common/AppLoader";
import Button from "@/components/ui/button/Button";
import { Modal } from "@/components/ui/modal";
import { AUTH_API_BASE_URL, ROLE_DASHBOARD_ROUTE, getAuthSession } from "@/lib/auth";
import { formatDateTimeForDisplay } from "@/lib/format";
import { closeOrderBill } from "@/lib/sales/api";
import { formatPaymentMethodLabel } from "@/lib/sales/format";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";

type SalesOrderDetailsClientProps = {
  invoiceId: string;
};

type RefundDraftItem = {
  orderLineId: string;
  name: string;
  unitPrice: number;
  maxQty: number;
  returnQty: number;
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
  const nestedOrder = order.order;
  if (nestedOrder && typeof nestedOrder === "object" && !Array.isArray(nestedOrder)) {
    const fromNested = resolveItems(nestedOrder as Record<string, unknown>);
    if (fromNested.length > 0) return fromNested;
  }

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

const resolveObject = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
};

const resolvePersonName = (order: Record<string, unknown> | null, key: "placedBy" | "receivedBy"): string => {
  if (!order) return "—";
  const nested = resolveObject(order.order);
  const source = nested ?? order;
  const obj = resolveObject(source[key]);
  if (!obj) return "—";
  return getField(obj, ["name"], "—");
};

const resolveCustomer = (order: Record<string, unknown> | null): string => {
  if (!order) return "—";
  const direct = getField(order, ["customerName"], "");
  if (direct) return direct;

  const nested = resolveObject(order.order);
  const customerObj = resolveObject(nested?.customer ?? order.customer);
  if (!customerObj) return "—";
  return getField(customerObj, ["name"], "—");
};

const resolveCustomerMobile = (order: Record<string, unknown> | null): string => {
  if (!order) return "—";
  const direct = getField(order, ["customerMobile", "mobileNumber", "customerPhone"], "");
  if (direct) return direct;

  const nested = resolveObject(order.order);
  const customerObj = resolveObject(nested?.customer ?? order.customer);
  if (!customerObj) return "—";
  return getField(customerObj, ["mobileNumber", "phone", "contactNumber", "mobile"], "—");
};

export default function SalesOrderDetailsClient({ invoiceId }: SalesOrderDetailsClientProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [orderRow, setOrderRow] = useState<Record<string, unknown> | null>(null);
  const [isVoiding, setIsVoiding] = useState(false);
  const [isWasting, setIsWasting] = useState(false);
  const [isRefunding, setIsRefunding] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [isVoidModalOpen, setIsVoidModalOpen] = useState(false);
  const [isWasteModalOpen, setIsWasteModalOpen] = useState(false);
  const [isRefundModalOpen, setIsRefundModalOpen] = useState(false);
  const [wasteReasonInput, setWasteReasonInput] = useState("End of day leftovers");
  const [refundItems, setRefundItems] = useState<RefundDraftItem[]>([]);

  const loadOrder = useCallback(async () => {
    const session = getAuthSession();
    if (!session) {
      router.replace("/signin");
      return;
    }
    if (session.user.role !== "admin" && session.user.role !== "cashier") {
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
  }, [invoiceId, router]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  const getOrderId = useCallback(() => getField(orderRow ?? {}, ["id", "saleOrderId"], ""), [orderRow]);

  const callOrderPatch = useCallback(
    async (path: string, body?: Record<string, unknown>) => {
      const session = getAuthSession();
      if (!session) {
        router.replace("/signin");
        throw new Error("Session expired. Please sign in again.");
      }

      const response = await fetch(`${AUTH_API_BASE_URL}${path}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.accessToken}`,
        },
        credentials: "omit",
        body: body ? JSON.stringify(body) : undefined,
      });

      const text = (await response.text()).trim();
      if (!response.ok) {
        throw new Error(text || `Request failed (${response.status})`);
      }
    },
    [router]
  );

  const handleVoid = useCallback(async () => {
    const orderId = getOrderId();
    if (!orderId) {
      toast.error("Order ID is missing.");
      return;
    }

    try {
      setIsVoiding(true);
      await callOrderPatch(`/orders/${encodeURIComponent(orderId)}/void`);
      toast.success("Order voided successfully.");
      setIsVoidModalOpen(false);
      await loadOrder();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to void order.");
    } finally {
      setIsVoiding(false);
    }
  }, [callOrderPatch, getOrderId, loadOrder]);

  const handleWaste = useCallback(async () => {
    const orderId = getOrderId();
    if (!orderId) {
      toast.error("Order ID is missing.");
      return;
    }
    if (!wasteReasonInput.trim()) {
      toast.error("Waste reason is required.");
      return;
    }

    try {
      setIsWasting(true);
      await callOrderPatch(`/orders/${encodeURIComponent(orderId)}/waste`, { reason: wasteReasonInput.trim() });
      toast.success("Order marked as waste.");
      setIsWasteModalOpen(false);
      await loadOrder();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to mark waste.");
    } finally {
      setIsWasting(false);
    }
  }, [callOrderPatch, getOrderId, loadOrder, wasteReasonInput]);

  const itemRows = useMemo(() => (orderRow ? resolveItems(orderRow) : []), [orderRow]);

  const buildRefundDraftItems = useCallback((): RefundDraftItem[] => {
    return itemRows
      .map((row, index) => {
        const orderLineId = getField(row, ["orderLineId", "lineId", "id", "itemId"], `line-${index + 1}`);
        const name = getField(row, ["menuItemName", "itemName", "name", "productName", "title"], `Item ${index + 1}`);
        const qty = toNumber(row.qty ?? row.quantity ?? 0);
        const returnedQty = toNumber(row.returnedQty ?? row.returnQty ?? row.return_quantity ?? 0);
        const maxQty = Math.max(0, qty - returnedQty);
        const unitPrice = toNumber(row.price ?? row.unitPrice ?? row.unit_price ?? row.sellingPrice);
        return { orderLineId, name, unitPrice, maxQty, returnQty: 0 };
      })
      .filter((item) => item.maxQty > 0);
  }, [itemRows]);

  const openRefundModal = useCallback(() => {
    if (!orderRow) return;
    setRefundItems(buildRefundDraftItems());
    setIsRefundModalOpen(true);
  }, [buildRefundDraftItems, orderRow]);

  const updateRefundQty = useCallback((orderLineId: string, nextQty: number) => {
    setRefundItems((prev) =>
      prev.map((item) =>
        item.orderLineId === orderLineId
          ? {
              ...item,
              returnQty: Math.min(item.maxQty, Math.max(0, Number.isFinite(nextQty) ? Math.floor(nextQty) : 0)),
            }
          : item
      )
    );
  }, []);

  const handleRefund = useCallback(async () => {
    const orderId = getOrderId();
    if (!orderId) {
      toast.error("Order ID is missing.");
      return;
    }
    const selectedItems = refundItems.filter((item) => item.returnQty > 0);
    if (selectedItems.length === 0) {
      toast.error("Select at least one item quantity to refund.");
      return;
    }

    try {
      setIsRefunding(true);
      await callOrderPatch(`/orders/${encodeURIComponent(orderId)}/refund`, {
        items: selectedItems.map((item) => {
          const amount = item.returnQty * item.unitPrice;
          return {
            orderLineId: item.orderLineId,
            returnQty: item.returnQty,
            returnAmount: amount,
            refundAmount: amount,
          };
        }),
      });
      toast.success("Refund processed successfully.");
      setIsRefundModalOpen(false);
      await loadOrder();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to process refund.");
    } finally {
      setIsRefunding(false);
    }
  }, [callOrderPatch, getOrderId, loadOrder, refundItems]);

  const handleCloseBill = useCallback(async () => {
    const orderId = getOrderId();
    if (!orderId) {
      toast.error("Order ID is missing.");
      return;
    }
    const session = getAuthSession();
    if (!session?.accessToken) {
      router.replace("/signin");
      toast.error("Session expired. Please sign in again.");
      return;
    }
    if (session.user.role !== "admin") {
      toast.error("Only restaurant admins can close bills.");
      return;
    }

    try {
      setIsClosing(true);
      await closeOrderBill(session.accessToken, orderId, false);
      toast.success("Bill closed successfully.");
      await loadOrder();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to close bill.");
    } finally {
      setIsClosing(false);
    }
  }, [getOrderId, loadOrder, router]);

  const computedItemsNetTotal = useMemo(
    () =>
      itemRows.reduce(
        (sum, row) =>
          sum +
          toNumber(
            row.netAmount ??
              row.netTotal ??
              row.total ??
              row.amount ??
              toNumber(row.qty ?? row.quantity) * toNumber(row.price ?? row.unitPrice ?? row.unit_price)
          ),
        0
      ),
    [itemRows]
  );

  const billingSummary = useMemo(() => {
    const billTotal = toNumber(orderRow?.billTotal ?? orderRow?.totalAmount ?? computedItemsNetTotal);
    const billDiscount = toNumber(
      orderRow?.billDiscountValue ?? orderRow?.discount ?? orderRow?.billDiscount ?? orderRow?.bill_discount
    );
    const vatAmount = toNumber(orderRow?.vatAmount ?? orderRow?.vat);
    const serviceCharge = toNumber(orderRow?.serviceCharge ?? orderRow?.serviceChargePercent ?? orderRow?.service_charge);
    const extraCharges = toNumber(orderRow?.extraCharge ?? orderRow?.extraChargesAmount ?? orderRow?.extra_charges);
    const totalAmount = toNumber(orderRow?.totalAmount ?? orderRow?.netAmount ?? billTotal - billDiscount + vatAmount);

    return { billTotal, billDiscount, vatAmount, serviceCharge, extraCharges, totalAmount };
  }, [computedItemsNetTotal, orderRow]);

  if (isLoading) return <AppLoader message="Loading sales order details..." />;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">Invoice Details</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Invoice:{" "}
            {orderRow
              ? getField(orderRow, ["invoiceNo", "invoice_no", "refNo", "ref_no", "invoiceId", "saleOrderId", "id"])
              : decodeURIComponent(invoiceId)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!orderRow || isVoiding || isWasting || isRefunding || isClosing}
            onClick={() => setIsVoidModalOpen(true)}
          >
            {isVoiding ? "Voiding..." : "Void"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!orderRow || isVoiding || isWasting || isRefunding || isClosing}
            onClick={() => setIsWasteModalOpen(true)}
          >
            {isWasting ? "Saving..." : "Waste"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!orderRow || isVoiding || isWasting || isRefunding || isClosing}
            onClick={openRefundModal}
          >
            {isRefunding ? "Refunding..." : "Refund"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!orderRow || isVoiding || isWasting || isRefunding || isClosing}
            onClick={handleCloseBill}
          >
            {isClosing ? "Closing..." : "Close Bill"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!orderRow || isVoiding || isWasting || isRefunding}
            onClick={() => window.print()}
          >
            Print
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => router.push("/manage-sales")}>
            Back to Orders
          </Button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          {error}
        </div>
      ) : null}

      <section className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
        <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">Invoice Header</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
          <div className="rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700">
            <p className="text-xs text-gray-500 dark:text-gray-400">Created On</p>
            <p className="text-sm font-medium text-gray-800 dark:text-gray-100">
              {formatDateTimeForDisplay(getField(orderRow ?? {}, ["createdAt", "invoiceDate", "date"], ""))}
            </p>
          </div>
          <div className="rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700">
            <p className="text-xs text-gray-500 dark:text-gray-400">Order Placed By</p>
            <p className="text-sm font-medium text-gray-800 dark:text-gray-100">{resolvePersonName(orderRow, "placedBy")}</p>
          </div>
          <div className="rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700">
            <p className="text-xs text-gray-500 dark:text-gray-400">Payment Received By</p>
            <p className="text-sm font-medium text-gray-800 dark:text-gray-100">{resolvePersonName(orderRow, "receivedBy")}</p>
          </div>
          <div className="rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700">
            <p className="text-xs text-gray-500 dark:text-gray-400">Payment Method</p>
            <p className="text-sm font-medium text-gray-800 dark:text-gray-100">{formatPaymentMethodLabel(orderRow)}</p>
          </div>
          <div className="rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700">
            <p className="text-xs text-gray-500 dark:text-gray-400">Customer</p>
            <p className="text-sm font-medium text-gray-800 dark:text-gray-100">{resolveCustomer(orderRow)}</p>
          </div>
          <div className="rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700">
            <p className="text-xs text-gray-500 dark:text-gray-400">Customer Mobile</p>
            <p className="text-sm font-medium text-gray-800 dark:text-gray-100">{resolveCustomerMobile(orderRow)}</p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section className="space-y-3 rounded-xl border border-gray-200 p-4 xl:col-span-2 dark:border-gray-800">
          <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">Order Items</h2>
          <AdminTableFrame>
            <Table className="divide-y divide-gray-200 dark:divide-gray-700">
              <TableHeader>
                <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  <TableCell isHeader className="px-3 py-3">Item ID</TableCell>
                  <TableCell isHeader className="px-3 py-3">Item Name</TableCell>
                  <TableCell isHeader className="px-3 py-3 text-right">Price</TableCell>
                  <TableCell isHeader className="px-3 py-3 text-right">Quantity</TableCell>
                  <TableCell isHeader className="px-3 py-3 text-right">Discount</TableCell>
                  <TableCell isHeader className="px-3 py-3 text-right">Net Amount</TableCell>
                  <TableCell isHeader className="px-3 py-3 text-right">Returned Amount</TableCell>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                {itemRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400">
                      No line items available for this order.
                    </TableCell>
                  </TableRow>
                ) : (
                  itemRows.map((row, index) => (
                    <TableRow key={`${getField(row, ["id", "itemId"], `item-${index + 1}`)}-${index}`}>
                      <TableCell className="px-3 py-3 text-sm text-gray-700 dark:text-gray-200">
                        {getField(row, ["menuItemId", "itemId", "id"])}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                        {getField(row, ["menuItemName", "itemName", "name", "productName", "title"])}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right text-sm text-gray-600 dark:text-gray-300">
                        {formatMoney(row.price ?? row.unitPrice ?? row.unit_price ?? row.sellingPrice)}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right text-sm text-gray-600 dark:text-gray-300">
                        {formatMoney(row.qty ?? row.quantity ?? 0)}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right text-sm text-gray-600 dark:text-gray-300">
                        {formatMoney(row.discount)}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right text-sm text-gray-800 dark:text-gray-100">
                        {formatMoney(row.netAmount ?? row.netTotal ?? row.total ?? row.amount)}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right text-sm text-gray-800 dark:text-gray-100">
                        {formatMoney(row.returnedAmount)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </AdminTableFrame>
        </section>

        <section className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
          <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">Billing Summary</h2>
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-gray-500 dark:text-gray-400">Bill Total</span>
              <span className="text-right font-medium text-gray-800 dark:text-gray-100">LKR {formatMoney(billingSummary.billTotal)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-500 dark:text-gray-400">Bill Discount</span>
              <span className="text-right font-medium text-gray-800 dark:text-gray-100">LKR {formatMoney(billingSummary.billDiscount)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-500 dark:text-gray-400">VAT Amount</span>
              <span className="text-right font-medium text-gray-800 dark:text-gray-100">LKR {formatMoney(billingSummary.vatAmount)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-500 dark:text-gray-400">Service Charge</span>
              <span className="text-right font-medium text-gray-800 dark:text-gray-100">LKR {formatMoney(billingSummary.serviceCharge)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-500 dark:text-gray-400">Extra Charges</span>
              <span className="text-right font-medium text-gray-800 dark:text-gray-100">LKR {formatMoney(billingSummary.extraCharges)}</span>
            </div>
            <div className="mt-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 dark:border-brand-500/30 dark:bg-brand-500/10">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-brand-700 dark:text-brand-300">Total Amount</span>
                <span className="text-right text-base font-bold text-brand-700 dark:text-brand-200">
                  LKR {formatMoney(billingSummary.totalAmount)}
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      <Modal isOpen={isVoidModalOpen} onClose={() => setIsVoidModalOpen(false)} className="max-w-md p-5 sm:p-6">
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">Confirm Void</h3>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Are you sure you want to void this invoice? This will restore inventory for consumed items.
          </p>
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsVoidModalOpen(false)} disabled={isVoiding}>
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={handleVoid} disabled={isVoiding}>
              {isVoiding ? "Voiding..." : "Confirm Void"}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={isWasteModalOpen} onClose={() => setIsWasteModalOpen(false)} className="max-w-md p-5 sm:p-6">
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">Mark as Waste</h3>
          <p className="text-sm text-gray-600 dark:text-gray-300">Provide a reason for marking this invoice as waste.</p>
          <div className="space-y-1.5">
            <label htmlFor="waste-reason" className="text-xs font-medium text-gray-600 dark:text-gray-400">
              Reason
            </label>
            <textarea
              id="waste-reason"
              value={wasteReasonInput}
              onChange={(e) => setWasteReasonInput(e.target.value)}
              className="min-h-24 w-full rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
              placeholder="Enter waste reason"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsWasteModalOpen(false)} disabled={isWasting}>
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={handleWaste} disabled={isWasting}>
              {isWasting ? "Saving..." : "Confirm Waste"}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={isRefundModalOpen} onClose={() => setIsRefundModalOpen(false)} className="max-w-md p-5 sm:p-6">
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">Confirm Refund</h3>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Select return quantity per item. Refund is computed as unit price x return quantity.
          </p>
          <div className="max-h-72 space-y-2 overflow-y-auto rounded-lg border border-gray-200 p-2 dark:border-gray-700">
            {refundItems.length === 0 ? (
              <p className="px-2 py-3 text-sm text-gray-500 dark:text-gray-400">No refundable items available.</p>
            ) : (
              refundItems.map((item) => (
                <div
                  key={item.orderLineId}
                  className="grid grid-cols-12 items-center gap-2 rounded-md border border-gray-100 p-2 dark:border-gray-800"
                >
                  <div className="col-span-7">
                    <p className="text-sm font-medium text-gray-800 dark:text-gray-100">{item.name}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Max: {item.maxQty} | Unit: LKR {formatMoney(item.unitPrice)}
                    </p>
                  </div>
                  <div className="col-span-5">
                    <input
                      type="number"
                      min={0}
                      max={item.maxQty}
                      step={1}
                      value={item.returnQty}
                      onChange={(e) => updateRefundQty(item.orderLineId, Number(e.target.value))}
                      className="h-9 w-full rounded-lg border border-gray-300 bg-transparent px-2 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                    />
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsRefundModalOpen(false)} disabled={isRefunding}>
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={handleRefund} disabled={isRefunding}>
              {isRefunding ? "Processing..." : "Confirm Refund"}
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
