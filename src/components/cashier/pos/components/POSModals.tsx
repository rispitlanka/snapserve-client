import Input from "@/components/form/input/InputField";
import Button from "@/components/ui/button/Button";
import { Modal } from "@/components/ui/modal";
import { PaperPlaneIcon, PendingIcon, PurchasesIcon, UserIcon } from "@/icons";
import { formatPaymentMethodCode, formatSaleTypeLabel } from "@/lib/format";
import PhoneRoundedIcon from "@mui/icons-material/PhoneRounded";
import type { SvgIconComponent } from "@mui/icons-material";
import { useEffect, useMemo, useState } from "react";
import { computeOrderItemNetTotal, computePosBillBreakdown } from "../state/pos.selectors";
import type { ActiveDraftOrder, DiscountType, PaymentMethod, OrderType, PosTable, SplitPaymentLine, TableStatus } from "../state/pos.types";
import type { CustomerChoice, MenuItem, OrderItem } from "../types";
import OrderDiscountModal from "./OrderDiscountModal";
import UnifiedItemConfigurationModal from "./UnifiedItemConfigurationModal";

const PAYMENT_METHODS = ["CASH", "CARD", "BANK_TRANSFER", "CREDIT"] as const satisfies readonly PaymentMethod[];

function createInitialPaymentAmounts(total: number): Record<PaymentMethod, string> {
  return {
    CASH: total > 0 ? total.toFixed(2) : "0",
    CARD: "0",
    BANK_TRANSFER: "0",
    CREDIT: "0",
  };
}

function getDraftCustomerDisplay(draft: ActiveDraftOrder) {
  const name = draft.selectedCustomer?.name?.trim() || draft.deliveryCustomerName.trim();
  const phone = draft.selectedCustomer?.mobileNumber?.trim() || draft.deliveryCustomerMobile.trim();
  return { name, phone };
}

function getDraftOrderTypeMeta(draft: ActiveDraftOrder): {
  label: string;
  Icon: SvgIconComponent;
  iconClassName: string;
} {
  if (draft.orderType === "DINEIN" && !draft.selectedTable) {
    return {
      label: "Take-Away (Dine-In Queue)",
      Icon: PendingIcon,
      iconClassName: "text-warning-600 dark:text-warning-400",
    };
  }
  if (draft.orderType === "DELIVERY") {
    return {
      label: formatSaleTypeLabel("DELIVERY"),
      Icon: PaperPlaneIcon,
      iconClassName: "text-brand-600 dark:text-brand-400",
    };
  }
  return {
    label: formatSaleTypeLabel(draft.orderType as OrderType),
    Icon: PurchasesIcon,
    iconClassName: "text-gray-600 dark:text-gray-300",
  };
}

type POSModalsProps = {
  isCustomerModalOpen: boolean;
  isTableModalOpen: boolean;
  isOrdersModalOpen: boolean;
  isDiscountModalOpen: boolean;
  isItemOptionsModalOpen: boolean;
  isPaymentModalOpen: boolean;
  customersError: string;
  isCustomersLoading: boolean;
  filteredCustomers: CustomerChoice[];
  customerSearch: string;
  tablesError: string;
  isTablesLoading: boolean;
  tables: PosTable[];
  tableStatusClass: Record<TableStatus, string>;
  occupiedDineInTableIds: Set<string>;
  selectedTable: string;
  activeOrders: ActiveDraftOrder[];
  activeOrderId: string;
  nonDineInOrders: ActiveDraftOrder[];
  subtotal: number;
  total: number;
  orderItems: OrderItem[];
  discountType: DiscountType;
  discountPercent: number;
  discountFixedAmount: number;
  discountAmount: number;
  discountReason: string;
  selectedMenuItem: MenuItem | null;
  selectedVariantId: string;
  editingItemLineId: string;
  editQuantity: number;
  initialAddonIds?: string[];
  initialNotes?: string;
  isSubmitting: boolean;
  isCreatingCustomer: boolean;
  onCustomerSearchChange: (value: string) => void;
  onSelectCustomer: (customer: CustomerChoice) => void;
  onCreateCustomer: (name: string, mobileNumber: string, address: string) => void;
  onCloseCustomerModal: () => void;
  onCloseTableModal: () => void;
  onSwitchDraftOrder: (draftId: string) => void;
  onSelectTable: (tableId: string) => void;
  onCloseOrdersModal: () => void;
  onCloseDiscountModal: () => void;
  onDiscountReasonChange: (value: string) => void;
  onApplyOrderDiscount: (type: DiscountType, value: number, reason: string) => void;
  onApplyItemDiscount: (lineIds: string[], type: DiscountType, value: number, reason: string) => void;
  onCloseItemOptionsModal: () => void;
  onSubmitItemConfigurations: (configs: import("../domain/item-configuration").ItemConfigurationSubmit[]) => void;
  onClosePaymentModal: () => void;
  onPay: (payments: SplitPaymentLine[]) => void;
};

export default function POSModals(props: POSModalsProps) {
  const {
    isCustomerModalOpen,
    isTableModalOpen,
    isOrdersModalOpen,
    isDiscountModalOpen,
    isItemOptionsModalOpen,
    isPaymentModalOpen,
    customersError,
    isCustomersLoading,
    filteredCustomers,
    customerSearch,
    tablesError,
    isTablesLoading,
    tables,
    tableStatusClass,
    occupiedDineInTableIds,
    selectedTable,
    activeOrders,
    activeOrderId,
    nonDineInOrders,
    subtotal,
    total,
    orderItems,
    discountType,
    discountPercent,
    discountFixedAmount,
    discountAmount,
    discountReason,
    selectedMenuItem,
    selectedVariantId,
    editingItemLineId,
    editQuantity,
    initialAddonIds,
    initialNotes,
    isSubmitting,
    isCreatingCustomer,
    onCustomerSearchChange,
    onSelectCustomer,
    onCreateCustomer,
    onCloseCustomerModal,
    onCloseTableModal,
    onSwitchDraftOrder,
    onSelectTable,
    onCloseOrdersModal,
    onCloseDiscountModal,
    onDiscountReasonChange,
    onApplyOrderDiscount,
    onApplyItemDiscount,
    onCloseItemOptionsModal,
    onSubmitItemConfigurations,
    onClosePaymentModal,
    onPay,
  } = props;
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerMobile, setNewCustomerMobile] = useState("");
  const [paymentAmounts, setPaymentAmounts] = useState<Record<PaymentMethod, string>>(() =>
    createInitialPaymentAmounts(total)
  );
  const [preferredPaymentMethod, setPreferredPaymentMethod] = useState<PaymentMethod>("CASH");

  useEffect(() => {
    if (!isPaymentModalOpen) return;
    const handle = setTimeout(() => {
      setPaymentAmounts(createInitialPaymentAmounts(total));
      setPreferredPaymentMethod("CASH");
    }, 0);
    return () => clearTimeout(handle);
  }, [isPaymentModalOpen, total]);

  const paymentSummary = useMemo(() => {
    const parsedRows = PAYMENT_METHODS.map((method) => {
      const amount = Number(paymentAmounts[method]);
      return {
        method,
        amountValue: Number.isFinite(amount) ? Math.max(0, amount) : 0,
      };
    });
    const collectedRows = parsedRows.filter((row) => row.method !== "CREDIT" && row.amountValue > 0);
    const totalPaid = collectedRows.reduce((sum, row) => sum + row.amountValue, 0);
    const outstanding = Math.max(0, total - totalPaid);
    const overPaid = Math.max(0, totalPaid - total);
    return { parsedRows, collectedRows, totalPaid, outstanding, overPaid };
  }, [paymentAmounts, total]);

  const selectPreferredPaymentMethod = (method: PaymentMethod) => {
    setPreferredPaymentMethod(method);
    if (method === "CREDIT") {
      setPaymentAmounts({
        CASH: "0",
        CARD: "0",
        BANK_TRANSFER: "0",
        CREDIT: "0",
      });
      return;
    }
    setPaymentAmounts({
      CASH: method === "CASH" ? (total > 0 ? total.toFixed(2) : "0") : "0",
      CARD: method === "CARD" ? (total > 0 ? total.toFixed(2) : "0") : "0",
      BANK_TRANSFER: method === "BANK_TRANSFER" ? (total > 0 ? total.toFixed(2) : "0") : "0",
      CREDIT: "0",
    });
  };

  const updatePaymentAmount = (method: PaymentMethod, amount: string) => {
    setPaymentAmounts((prev) => ({ ...prev, [method]: amount }));
    if (Number(amount) > 0) {
      setPreferredPaymentMethod(method);
    }
  };

  return (
    <>
      <Modal isOpen={isCustomerModalOpen} onClose={onCloseCustomerModal} className="mx-4 max-w-2xl p-5 dark:bg-gray-900">
        <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Customers</h3>
        {customersError ? (
          <div className="mt-3 rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-xs text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
            {customersError}
          </div>
        ) : null}
        <div className="mt-3 space-y-2">
          <Input
            id="customer-search"
            type="text"
            value={customerSearch}
            onChange={(e) => onCustomerSearchChange(e.target.value)}
            placeholder="Search by name or phone..."
            className="h-10! w-full border-gray-300 bg-white text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
          />
          <Button
            size="sm"
            type="button"
            onClick={() => filteredCustomers[0] && onSelectCustomer(filteredCustomers[0])}
            disabled={isCustomersLoading || filteredCustomers.length === 0}
            className="h-10 w-full"
          >
            Select
          </Button>
        </div>
        <div className="mt-3 space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
          <Input
            id="new-customer-name"
            type="text"
            value={newCustomerName}
            onChange={(e) => setNewCustomerName(e.target.value)}
            placeholder="New customer name"
            className="h-10! w-full border-gray-300 bg-white text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
          />
          <Input
            id="new-customer-mobile"
            type="text"
            value={newCustomerMobile}
            onChange={(e) => setNewCustomerMobile(e.target.value)}
            placeholder="Mobile number"
            className="h-10! w-full border-gray-300 bg-white text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
          />
          <Button
            size="sm"
            type="button"
            onClick={() => {
              onCreateCustomer(newCustomerName, newCustomerMobile, "");
              setNewCustomerName("");
              setNewCustomerMobile("");
            }}
            disabled={isCreatingCustomer}
            className="h-10 w-full"
          >
            {isCreatingCustomer ? "Adding..." : "Add"}
          </Button>
        </div>
        <div className="mt-4 max-h-[420px] space-y-2 overflow-y-auto">
          {isCustomersLoading ? (
            <div className="rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500 dark:border-gray-700">
              Loading customers...
            </div>
          ) : null}
          {!isCustomersLoading && filteredCustomers.length === 0 ? (
            <div className="rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500 dark:border-gray-700">
              No customers found.
            </div>
          ) : null}
          {filteredCustomers.map((customer) => (
            <button
              key={customer.id}
              type="button"
              className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-left hover:border-brand-300 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-brand-500/40"
              onClick={() => onSelectCustomer(customer)}
            >
              <p className="text-sm font-medium text-gray-800 dark:text-gray-100">{customer.name}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">{customer.mobileNumber || "No mobile"}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">{customer.address?.trim() || "No address"}</p>
            </button>
          ))}
        </div>
      </Modal>

      <Modal isOpen={isTableModalOpen} onClose={onCloseTableModal} className="mx-4 max-w-2xl p-5 dark:bg-gray-900">
        <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Restaurant Tables</h3>
        {tablesError ? (
          <div className="mt-3 rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-xs text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
            {tablesError}
          </div>
        ) : null}
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3">
          {isTablesLoading ? (
            <div className="col-span-full rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500 dark:border-gray-700">
              Loading tables...
            </div>
          ) : null}
          {!isTablesLoading && tables.length === 0 ? (
            <div className="col-span-full rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500 dark:border-gray-700">
              No tables available.
            </div>
          ) : null}
          {tables.map((table) => {
            const computedStatus: TableStatus =
              table.status === "INACTIVE" ? "INACTIVE" : occupiedDineInTableIds.has(table.id) ? "OCCUPIED" : "AVAILABLE";
            return (
              <button
                key={table.id}
                type="button"
                className={`rounded-xl border p-3 text-left ${tableStatusClass[computedStatus]} ${
                  selectedTable === table.id ? "ring-2 ring-brand-400/70" : ""
                }`}
                disabled={computedStatus === "INACTIVE"}
                onClick={() => {
                  const existingDraft = activeOrders.find(
                    (order) => order.orderType === "DINEIN" && order.selectedTable === table.id && order.orderItems.length > 0
                  );
                  if (existingDraft) {
                    onSwitchDraftOrder(existingDraft.id);
                  } else {
                    onSelectTable(table.id);
                  }
                  onCloseTableModal();
                }}
              >
                <p className="font-semibold">{table.name}</p>
                <p className="mt-2 text-xs">{computedStatus}</p>
              </button>
            );
          })}
        </div>
      </Modal>

      <Modal isOpen={isOrdersModalOpen} onClose={onCloseOrdersModal} className="mx-4 max-w-2xl p-5 dark:bg-gray-900">
        <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Delivery & Take-Away Orders</h3>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          Dine-in orders without a table are shown here as takeaway queue items until a table is assigned.
        </p>
        <div className="mt-4 max-h-[420px] space-y-2 overflow-y-auto">
          {nonDineInOrders.length === 0 ? (
            <div className="rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500 dark:border-gray-700">
              No active delivery or take-away orders.
            </div>
          ) : (
            nonDineInOrders.map((draft) => (
              (() => {
                const subtotal = draft.orderItems.reduce((sum, item) => sum + computeOrderItemNetTotal(item), 0);
                const breakdown = computePosBillBreakdown({
                  subtotal,
                  discountType: draft.discountType,
                  discountPercent: draft.discountPercent,
                  discountFixedAmount: draft.discountFixedAmount,
                });
                const { name: customerName, phone: customerPhone } = getDraftCustomerDisplay(draft);
                const orderTypeMeta = getDraftOrderTypeMeta(draft);
                const OrderTypeIcon = orderTypeMeta.Icon;

                return (
              <button
                key={draft.id}
                type="button"
                onClick={() => {
                  onSwitchDraftOrder(draft.id);
                  onCloseOrdersModal();
                }}
                className={`w-full rounded-lg border px-3 py-3 text-left ${
                  draft.id === activeOrderId
                    ? "border-brand-400 bg-brand-50 dark:border-brand-500 dark:bg-brand-500/15"
                    : "border-gray-200 bg-gray-50 hover:border-brand-300 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-brand-500/40"
                }`}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white dark:bg-gray-900 ${orderTypeMeta.iconClassName}`}
                  >
                    <OrderTypeIcon fontSize="small" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-gray-800 dark:text-gray-100">{draft.label}</p>
                        <p className="mt-0.5 text-xs font-medium text-gray-500 dark:text-gray-400">{orderTypeMeta.label}</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-gray-200 px-2 py-0.5 text-[11px] font-medium text-gray-600 dark:bg-gray-700 dark:text-gray-300">
                        {draft.orderItems.length} items
                      </span>
                    </div>

                    {customerName || customerPhone ? (
                      <div className="mt-2 space-y-1 rounded-lg border border-gray-200 bg-white px-2.5 py-2 dark:border-gray-600 dark:bg-gray-900/60">
                        {customerName ? (
                          <p className="flex items-center gap-1.5 text-sm font-medium text-gray-800 dark:text-gray-100">
                            <UserIcon fontSize="inherit" className="shrink-0 text-gray-500 dark:text-gray-400" />
                            <span className="truncate">{customerName}</span>
                          </p>
                        ) : null}
                        {customerPhone ? (
                          <p className="flex items-center gap-1.5 text-sm text-gray-600 dark:text-gray-300">
                            <PhoneRoundedIcon sx={{ fontSize: 16 }} className="shrink-0 text-gray-500 dark:text-gray-400" />
                            <span className="truncate">{customerPhone}</span>
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <p className="mt-2 text-xs italic text-gray-400 dark:text-gray-500">No customer assigned</p>
                    )}

                    <p className="mt-2 text-sm font-semibold text-brand-600 dark:text-brand-300">
                      Total: LKR {breakdown.total.toFixed(2)}
                    </p>
                  </div>
                </div>
              </button>
                );
              })()
            ))
          )}
        </div>
      </Modal>

      {isDiscountModalOpen ? (
        <OrderDiscountModal
          key={`discount-${activeOrderId}`}
          isOpen
          onClose={onCloseDiscountModal}
          orderItems={orderItems}
          subtotal={subtotal}
          discountType={discountType}
          discountPercent={discountPercent}
          discountFixedAmount={discountFixedAmount}
          discountAmount={discountAmount}
          discountReason={discountReason}
          onDiscountReasonChange={onDiscountReasonChange}
          onApplyOrderDiscount={onApplyOrderDiscount}
          onApplyItemDiscount={onApplyItemDiscount}
        />
      ) : null}

      {isItemOptionsModalOpen && selectedMenuItem ? (
        <UnifiedItemConfigurationModal
          key={`${selectedMenuItem.id}-${editingItemLineId || "new"}`}
          isOpen
          onClose={onCloseItemOptionsModal}
          selectedMenuItem={selectedMenuItem}
          selectedVariantId={selectedVariantId}
          editingItemLineId={editingItemLineId}
          editQuantity={editQuantity}
          initialAddonIds={initialAddonIds}
          initialNotes={initialNotes}
          onSubmitConfigurations={onSubmitItemConfigurations}
        />
      ) : null}

      <Modal isOpen={isPaymentModalOpen} onClose={onClosePaymentModal} className="mx-4 max-w-2xl p-5 dark:bg-gray-900">
        <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Payment</h3>
        <p className="mt-1 text-sm font-semibold text-gray-800 dark:text-gray-100">Total: LKR {total.toFixed(2)}</p>
        <div className="mt-4 space-y-3">
          <p className="text-xs text-gray-500 dark:text-gray-400">Tap a method to use it for the full amount, or enter split amounts below.</p>
          <div className="grid grid-cols-4 gap-2">
            {PAYMENT_METHODS.map((method) => {
              const selected = preferredPaymentMethod === method;
              return (
                <div key={method} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => selectPreferredPaymentMethod(method)}
                    className={`mb-2 flex min-h-11 w-full items-center justify-center rounded-lg border px-1 py-2 text-center text-xs font-semibold leading-tight transition sm:text-sm ${
                      selected
                        ? "border-brand-400 bg-brand-50 text-brand-700 ring-2 ring-brand-300/60 dark:border-brand-500 dark:bg-brand-500/15 dark:text-brand-300"
                        : "border-gray-300 bg-white text-gray-700 hover:border-brand-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
                    }`}
                  >
                    {formatPaymentMethodCode(method)}
                  </button>
                  {method === "CREDIT" ? (
                    <div className="flex h-10 items-center justify-center rounded-lg border border-dashed border-amber-300 bg-amber-50 px-2 text-center text-xs font-semibold text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
                      {paymentSummary.outstanding > 0 ? paymentSummary.outstanding.toFixed(2) : "0.00"}
                    </div>
                  ) : (
                    <Input
                      type="number"
                      min="0"
                      step={0.01}
                      value={paymentAmounts[method]}
                      onChange={(event) => updatePaymentAmount(method, event.target.value)}
                      placeholder="0.00"
                      className="h-10! px-2 text-center text-sm!"
                    />
                  )}
                </div>
              );
            })}
          </div>
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm dark:border-gray-700 dark:bg-gray-800">
            <div className="flex items-center justify-between">
              <span className="text-gray-500 dark:text-gray-400">Total Paid</span>
              <span className="font-medium text-gray-800 dark:text-gray-100">LKR {paymentSummary.totalPaid.toFixed(2)}</span>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="text-gray-500 dark:text-gray-400">Outstanding / Credit</span>
              <span className="font-medium text-gray-800 dark:text-gray-100">LKR {paymentSummary.outstanding.toFixed(2)}</span>
            </div>
            {paymentSummary.outstanding > 0 ? (
              <p className="mt-2 text-xs text-amber-600 dark:text-amber-300">
                The unpaid amount will be saved as a credit balance.
              </p>
            ) : null}
            {paymentSummary.overPaid > 0 ? (
              <p className="mt-2 text-xs text-error-500">Paid amount exceeds total by LKR {paymentSummary.overPaid.toFixed(2)}.</p>
            ) : null}
          </div>
          <div className="mt-3 flex items-center justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClosePaymentModal} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => onPay(paymentSummary.collectedRows.map((row) => ({ method: row.method, amount: row.amountValue })))}
              disabled={isSubmitting || paymentSummary.overPaid > 0}
            >
              {isSubmitting ? "Saving..." : paymentSummary.outstanding > 0 ? "Complete Sale as Credit" : "Complete Sale"}
            </Button>
          </div>
        </div>
      </Modal>

    </>
  );
}
