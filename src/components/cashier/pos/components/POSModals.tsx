import Input from "@/components/form/input/InputField";
import Button from "@/components/ui/button/Button";
import { Modal } from "@/components/ui/modal";
import { useEffect, useMemo, useRef, useState } from "react";
import { computeOrderItemNetTotal, computePosBillBreakdown } from "../state/pos.selectors";
import type { ActiveDraftOrder, DiscountType, PaymentMethod, PosTable, SplitPaymentLine, TableStatus } from "../state/pos.types";
import type { CustomerChoice, MenuItem, MenuItemAddon } from "../types";

function PosDiscountModalBody(props: {
  discountType: DiscountType;
  discountInput: string;
  subtotal: number;
  onDiscountInputChange: (value: string) => void;
  onApplyDiscount: (discountType: DiscountType, discountInput: string) => void;
  onClose: () => void;
}) {
  const {
    discountType,
    discountInput,
    subtotal,
    onDiscountInputChange,
    onApplyDiscount,
    onClose,
  } = props;

  const [modalDiscountType, setModalDiscountType] = useState<DiscountType>(discountType);

  const discountPreview = useMemo(() => {
    const parsed = Number(discountInput);
    if (modalDiscountType === "PERCENT") {
      const pct = Number.isFinite(parsed) && parsed >= 0 ? Math.min(parsed, 100) : 0;
      return computePosBillBreakdown({ subtotal, discountType: "PERCENT", discountPercent: pct, discountFixedAmount: 0 });
    }
    const fixed = Number.isFinite(parsed) && parsed >= 0 ? Math.min(parsed, subtotal) : 0;
    return computePosBillBreakdown({ subtotal, discountType: "AMOUNT", discountPercent: 0, discountFixedAmount: fixed });
  }, [discountInput, modalDiscountType, subtotal]);

  const amountQuickPicks = useMemo(() => {
    if (subtotal <= 0) return [];
    const picks = [50, 100, 250, 500, 1000].filter((value) => value < subtotal);
    const half = Math.round((subtotal / 2) * 100) / 100;
    const roundedHalf = half > 0 && half < subtotal ? [half] : [];
    return Array.from(new Set([...roundedHalf, ...picks])).sort((a, b) => a - b).slice(0, 5);
  }, [subtotal]);

  return (
    <>
      <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Apply Discount</h3>
      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Use a percentage or a fixed LKR amount; totals update as you type.</p>
      <div className="mt-3 space-y-2">
        <p className="text-xs font-medium text-gray-600 dark:text-gray-300">Discount type</p>
        <div className="flex rounded-lg border border-gray-200 p-0.5 dark:border-gray-700">
          {(["PERCENT", "AMOUNT"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => {
                setModalDiscountType(mode);
                onDiscountInputChange("");
              }}
              className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition ${
                modalDiscountType === mode
                  ? "bg-brand-500 text-white shadow-sm"
                  : "text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800"
              }`}
            >
              {mode === "PERCENT" ? "Percentage" : "Fixed amount"}
            </button>
          ))}
        </div>
        <label htmlFor="discount-input" className="text-xs text-gray-500 dark:text-gray-400">
          {modalDiscountType === "PERCENT" ? "Discount (%)" : "Discount (LKR)"}
        </label>
        <Input
          id="discount-input"
          type="number"
          value={discountInput}
          onChange={(e) => onDiscountInputChange(e.target.value)}
          placeholder={modalDiscountType === "PERCENT" ? "e.g. 10" : "e.g. 250"}
          className="h-10! border-gray-300 bg-white text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
        />
        {modalDiscountType === "PERCENT" ? (
          <div className="flex flex-wrap gap-2">
            {[5, 10, 15, 20, 25].map((pct) => (
              <button
                key={pct}
                type="button"
                className="rounded-md border border-gray-300 bg-white px-3 py-1 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                onClick={() => onDiscountInputChange(String(pct))}
              >
                {pct}%
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {amountQuickPicks.map((amt) => (
              <button
                key={amt}
                type="button"
                className="rounded-md border border-gray-300 bg-white px-3 py-1 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                onClick={() => onDiscountInputChange(String(amt))}
              >
                LKR {amt.toFixed(2)}
              </button>
            ))}
          </div>
        )}
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm dark:border-gray-700 dark:bg-gray-800">
          <div className="flex justify-between">
            <span className="text-gray-500 dark:text-gray-400">Subtotal</span>
            <span>LKR {subtotal.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-error-500">
            <span>Discount (preview)</span>
            <span>-LKR {discountPreview.discountAmount.toFixed(2)}</span>
          </div>
          {/* <div className="flex justify-between">
            <span className="text-gray-500 dark:text-gray-400">After discount (taxable)</span>
            <span>LKR {discountPreview.taxable.toFixed(2)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-500 dark:text-gray-400">VAT (5%)</span>
            <span>LKR {discountPreview.vatAmount.toFixed(2)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-500 dark:text-gray-400">Service (5%)</span>
            <span>LKR {discountPreview.serviceChargeAmount.toFixed(2)}</span>
          </div> */}
          <div className="mt-2 flex justify-between text-base font-bold text-brand-600 dark:text-brand-400">
            <span>Total after discount</span>
            <span>LKR {discountPreview.total.toFixed(2)}</span>
          </div>
        </div>
        <div className="mt-2 flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" size="sm" onClick={() => onApplyDiscount(modalDiscountType, discountInput)}>
            Apply Discount
          </Button>
        </div>
      </div>
    </>
  );
}

type POSModalsProps = {
  isCustomerModalOpen: boolean;
  isTableModalOpen: boolean;
  isOrdersModalOpen: boolean;
  isDiscountModalOpen: boolean;
  isItemOptionsModalOpen: boolean;
  isPaymentModalOpen: boolean;
  isReceiptPreviewModalOpen: boolean;
  isPreparingReceiptPreview: boolean;
  receiptPreviewHtml: string;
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
  discountType: DiscountType;
  discountInput: string;
  selectedMenuItem: MenuItem | null;
  selectedVariantId: string;
  selectedAddonIds: string[];
  baseItemPrice: number;
  selectedAddonsTotal: number;
  customizedItemPrice: number;
  editingItemLineId: string;
  editQuantity: number;
  editDiscountType: DiscountType;
  editDiscountPercent: number;
  editDiscountAmount: number;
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
  onDiscountInputChange: (value: string) => void;
  onApplyDiscount: (discountType: DiscountType, discountInput: string) => void;
  onCloseItemOptionsModal: () => void;
  onSelectVariant: (variantId: string) => void;
  onToggleAddonSelection: (addonId: string) => void;
  onConfirmItemOptions: () => void;
  onConfirmItemEdit: () => void;
  onEditQuantityChange: (quantity: number) => void;
  onEditDiscountTypeChange: (type: DiscountType) => void;
  onEditDiscountPercentChange: (percent: number) => void;
  onEditDiscountAmountChange: (amount: number) => void;
  onClosePaymentModal: () => void;
  onCloseReceiptPreviewModal: () => void;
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
    isReceiptPreviewModalOpen,
    isPreparingReceiptPreview,
    receiptPreviewHtml,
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
    discountType,
    discountInput,
    selectedMenuItem,
    selectedVariantId,
    selectedAddonIds,
    baseItemPrice,
    selectedAddonsTotal,
    customizedItemPrice,
    editingItemLineId,
    editQuantity,
    editDiscountType,
    editDiscountPercent,
    editDiscountAmount,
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
    onDiscountInputChange,
    onApplyDiscount,
    onCloseItemOptionsModal,
    onSelectVariant,
    onToggleAddonSelection,
    onConfirmItemOptions,
    onConfirmItemEdit,
    onEditQuantityChange,
    onEditDiscountTypeChange,
    onEditDiscountPercentChange,
    onEditDiscountAmountChange,
    onClosePaymentModal,
    onCloseReceiptPreviewModal,
    onPay,
  } = props;
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerMobile, setNewCustomerMobile] = useState("");
  const [newCustomerAddress, setNewCustomerAddress] = useState("");
  const [addonSearch, setAddonSearch] = useState("");
  const receiptPreviewFrameRef = useRef<HTMLIFrameElement | null>(null);
  const [paymentRows, setPaymentRows] = useState<Array<{ id: string; method: PaymentMethod; amount: string }>>([]);

  useEffect(() => {
    if (!isPaymentModalOpen) return;
    const initialRows: Array<{ id: string; method: PaymentMethod; amount: string }> = [
      {
        id: globalThis.crypto?.randomUUID?.() ?? `pay-${Date.now()}`,
        method: "CASH" as PaymentMethod,
        amount: total > 0 ? total.toFixed(2) : "0",
      },
    ];
    // Defer setting state to avoid synchronous setState inside the effect
    const handle = setTimeout(() => setPaymentRows(initialRows), 0);
    return () => clearTimeout(handle);
  }, [isPaymentModalOpen, total]);

  const paymentSummary = useMemo(() => {
    const parsedRows = paymentRows.map((row) => {
      const amount = Number(row.amount);
      return {
        ...row,
        amountValue: Number.isFinite(amount) ? Math.max(0, amount) : 0,
      };
    });
    const collectedRows = parsedRows.filter((row) => row.method !== "CREDIT");
    const totalPaid = collectedRows.reduce((sum, row) => sum + row.amountValue, 0);
    const outstanding = Math.max(0, total - totalPaid);
    const overPaid = Math.max(0, totalPaid - total);
    return { parsedRows, collectedRows, totalPaid, outstanding, overPaid };
  }, [paymentRows, total]);

  const handleCloseItemOptionsModal = () => {
    setAddonSearch("");
    onCloseItemOptionsModal();
  };

  const handlePrintReceiptPreview = () => {
    const printWindow = receiptPreviewFrameRef.current?.contentWindow;
    if (!printWindow) return;
    printWindow.focus();
    printWindow.print();
  };

  const groupedAddons = useMemo(() => {
    const addons = selectedMenuItem?.addons ?? [];
    const query = addonSearch.trim().toLowerCase();
    const filtered =
      query.length === 0
        ? addons
        : addons.filter((addon) => addon.name.toLowerCase().includes(query));

    const groups = filtered.reduce<Record<string, MenuItemAddon[]>>((acc, addon) => {
      const addonMeta = addon as MenuItemAddon & { group?: string; category?: string; type?: string };
      const groupName = (addonMeta.group || addonMeta.category || addonMeta.type || "Extras").trim();
      if (!acc[groupName]) acc[groupName] = [];
      acc[groupName].push(addon);
      return acc;
    }, {});

    return Object.entries(groups).sort((a, b) => a[0].localeCompare(b[0]));
  }, [selectedMenuItem, addonSearch]);

  const itemDiscountPreview = useMemo(() => {
    const lineGross = Math.max(customizedItemPrice, 0) * Math.max(editQuantity, 1);
    if (editDiscountType === "PERCENT") {
      const pct = Math.min(Math.max(editDiscountPercent, 0), 100);
      return (lineGross * pct) / 100;
    }
    return Math.min(Math.max(editDiscountAmount, 0), lineGross);
  }, [customizedItemPrice, editQuantity, editDiscountType, editDiscountPercent, editDiscountAmount]);

  const itemNetTotal = useMemo(
    () => Math.max(customizedItemPrice * Math.max(editQuantity, 1) - itemDiscountPreview, 0),
    [customizedItemPrice, editQuantity, itemDiscountPreview]
  );

  return (
    <>
      <Modal isOpen={isCustomerModalOpen} onClose={onCloseCustomerModal} className="mx-4 max-w-2xl p-5 dark:bg-gray-900">
        <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Customers</h3>
        {customersError ? (
          <div className="mt-3 rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-xs text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
            {customersError}
          </div>
        ) : null}
        <div className="mt-3 flex gap-2">
          <Input
            id="customer-search"
            type="text"
            value={customerSearch}
            onChange={(e) => onCustomerSearchChange(e.target.value)}
            placeholder="Search by name or phone..."
            className="h-10! border-gray-300 bg-white text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
          />
          <Button size="sm" type="button" onClick={() => filteredCustomers[0] && onSelectCustomer(filteredCustomers[0])} disabled={isCustomersLoading || filteredCustomers.length === 0}>
            Select
          </Button>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700 sm:grid-cols-2">
          <Input
            id="new-customer-name"
            type="text"
            value={newCustomerName}
            onChange={(e) => setNewCustomerName(e.target.value)}
            placeholder="New customer name"
            className="h-10! border-gray-300 bg-white text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
          />
          <Input
            id="new-customer-mobile"
            type="text"
            value={newCustomerMobile}
            onChange={(e) => setNewCustomerMobile(e.target.value)}
            placeholder="Mobile number"
            className="h-10! border-gray-300 bg-white text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
          />
          <Input
            id="new-customer-address"
            type="text"
            value={newCustomerAddress}
            onChange={(e) => setNewCustomerAddress(e.target.value)}
            placeholder="Address (optional)"
            className="h-10! border-gray-300 bg-white text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 sm:col-span-2"
          />
          <Button
            size="sm"
            type="button"
            onClick={() => {
              onCreateCustomer(newCustomerName, newCustomerMobile, newCustomerAddress);
              setNewCustomerName("");
              setNewCustomerMobile("");
              setNewCustomerAddress("");
            }}
            disabled={isCreatingCustomer}
            className="h-10 sm:col-span-2"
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
                return (
              <button
                key={draft.id}
                type="button"
                onClick={() => {
                  onSwitchDraftOrder(draft.id);
                  onCloseOrdersModal();
                }}
                className={`w-full rounded-lg border px-3 py-2.5 text-left ${
                  draft.id === activeOrderId
                    ? "border-brand-400 bg-brand-50 dark:border-brand-500 dark:bg-brand-500/15"
                    : "border-gray-200 bg-gray-50 hover:border-brand-300 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-brand-500/40"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-gray-800 dark:text-gray-100">{draft.label}</p>
                  <span className="text-xs text-gray-500 dark:text-gray-400">{draft.orderItems.length} items</span>
                </div>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  {draft.orderType === "DINEIN" && !draft.selectedTable ? "TAKEAWAY (DINE-IN QUEUE)" : draft.orderType}
                  {draft.selectedCustomer ? ` | Customer: ${draft.selectedCustomer.name}` : ""}
                </p>
                <p className="mt-1 text-xs font-medium text-brand-600 dark:text-brand-300">
                  Total: LKR {breakdown.total.toFixed(2)}
                </p>
              </button>
                );
              })()
            ))
          )}
        </div>
      </Modal>

      <Modal isOpen={isDiscountModalOpen} onClose={onCloseDiscountModal} className="mx-4 max-w-lg p-5 dark:bg-gray-900">
        {isDiscountModalOpen ? (
          <PosDiscountModalBody
            key={`${activeOrderId}:${discountType}`}
            discountType={discountType}
            discountInput={discountInput}
            subtotal={subtotal}
            onDiscountInputChange={onDiscountInputChange}
            onApplyDiscount={onApplyDiscount}
            onClose={onCloseDiscountModal}
          />
        ) : null}
      </Modal>

      <Modal isOpen={isItemOptionsModalOpen} onClose={handleCloseItemOptionsModal} className="mx-2 max-w-6xl overflow-hidden p-0 dark:bg-gray-900 sm:mx-4">
        <div className="max-h-[86vh] overflow-y-auto rounded-3xl">
          <div className="sticky top-0 z-10 rounded-t-3xl border-b border-gray-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-gray-700 dark:bg-gray-900/95 sm:px-5">
            <div className="pr-12 sm:pr-16">
              <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">{selectedMenuItem?.name ?? "Item"}</h3>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">Customize item, quantity, and discounts</p>
            </div>
          </div>

          <div className="grid gap-4 px-4 py-4 pb-28 sm:px-5 lg:grid-cols-[1.5fr_1fr] lg:items-start lg:gap-5 lg:pb-5">
            <div className="space-y-4">
              {(selectedMenuItem?.variants?.length ?? 0) > 0 ? (
                <section className="rounded-xl border border-gray-200 p-3 dark:border-gray-700">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Variant</p>
                    <p className="text-[11px] text-gray-400 dark:text-gray-500">Choose one option</p>
                  </div>
                  <div className="grid max-h-44 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-4">
                    {(selectedMenuItem?.variants ?? []).map((variant) => {
                      const selected = selectedVariantId === variant.id;
                      return (
                        <button
                          key={variant.id}
                          type="button"
                          onClick={() => onSelectVariant(variant.id)}
                          className={`relative flex min-h-12 w-full items-center rounded-xl border px-3 text-left text-sm transition ${
                            selected
                              ? "border-brand-400 bg-brand-50 text-brand-700 ring-2 ring-brand-300/60 dark:border-brand-500 dark:bg-brand-500/15 dark:text-brand-300"
                              : "border-gray-300 bg-white text-gray-700 hover:border-brand-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-brand-500/40"
                          }`}
                        >
                          <span className="line-clamp-1 font-medium">{variant.name}</span>
                          {selected ? (
                            <span className="absolute right-2 top-2 inline-flex h-4 w-4 items-center justify-center rounded-full bg-brand-500 text-white">
                              <svg viewBox="0 0 20 20" className="h-3 w-3 fill-current" aria-hidden="true">
                                <path d="M7.6 13.2 4.4 10l-1.4 1.4 4.6 4.6L17 6.6l-1.4-1.4z" />
                              </svg>
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {(selectedMenuItem?.addons?.length ?? 0) > 0 ? (
                <section className="rounded-xl border border-gray-200 p-3 dark:border-gray-700">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Add-ons</p>
                    <p className="text-[11px] text-gray-400 dark:text-gray-500">Select multiple add-ons</p>
                  </div>
                  <Input
                    type="text"
                    value={addonSearch}
                    onChange={(e) => setAddonSearch(e.target.value)}
                    placeholder="Search add-ons"
                    className="h-9!"
                  />
                  <div className="mt-3 max-h-64 space-y-3 overflow-y-auto pr-1">
                    {groupedAddons.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-gray-300 p-3 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">
                        No add-ons match your search.
                      </div>
                    ) : (
                      groupedAddons.map(([groupName, addons]) => (
                        <div key={groupName}>
                          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500">{groupName}</p>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                            {addons.map((addon) => {
                              const checked = selectedAddonIds.includes(addon.id);
                              return (
                                <button
                                  key={addon.id}
                                  type="button"
                                  onClick={() => onToggleAddonSelection(addon.id)}
                                  className={`relative rounded-xl border px-3 py-2 text-left text-sm transition ${
                                    checked
                                      ? "border-brand-400 bg-brand-50 text-brand-700 ring-2 ring-brand-300/60 dark:border-brand-500 dark:bg-brand-500/15 dark:text-brand-300"
                                      : "border-gray-300 bg-white text-gray-700 hover:border-brand-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-brand-500/40"
                                  }`}
                                >
                                  <span className="line-clamp-1 block font-medium">{addon.name}</span>
                                  <span className="mt-0.5 block text-[11px] text-gray-500 dark:text-gray-400">LKR {addon.price.toFixed(2)}</span>
                                  {checked ? (
                                    <span className="absolute right-2 top-2 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-500 px-1 text-[10px] font-semibold text-white">
                                      1
                                    </span>
                                  ) : null}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              ) : null}

              <section className="rounded-xl border border-gray-200 p-3 dark:border-gray-700">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Item Discount</p>
                <div className="mt-2 flex rounded-lg border border-gray-200 p-0.5 dark:border-gray-700">
                  {(["PERCENT", "AMOUNT"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        onEditDiscountTypeChange(mode);
                        if (mode === "PERCENT") {
                          onEditDiscountPercentChange(0);
                        } else {
                          onEditDiscountAmountChange(0);
                        }
                      }}
                      className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition ${
                        editDiscountType === mode
                          ? "bg-brand-500 text-white"
                          : "text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800"
                      }`}
                    >
                      {mode === "PERCENT" ? "% Percent" : "LKR Amount"}
                    </button>
                  ))}
                </div>
                <Input
                  type="number"
                  value={editDiscountType === "PERCENT" ? editDiscountPercent : editDiscountAmount}
                  onChange={(e) => {
                    const value = Number(e.target.value) || 0;
                    if (editDiscountType === "PERCENT") {
                      onEditDiscountPercentChange(Math.min(Math.max(value, 0), 100));
                    } else {
                      onEditDiscountAmountChange(Math.max(value, 0));
                    }
                  }}
                  min="0"
                  placeholder={editDiscountType === "PERCENT" ? "10" : "250"}
                  className="mt-2 h-10!"
                />
                <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">Discount: LKR {itemDiscountPreview.toFixed(2)}</p>
              </section>

            </div>

            <aside className="space-y-3 lg:sticky lg:top-20">
              <section className="rounded-xl border border-gray-200 p-3 dark:border-gray-700">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Quantity</p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onEditQuantityChange(Math.max(1, editQuantity - 1))}
                    className="h-10 rounded-lg border border-gray-300 text-lg font-semibold text-gray-700 transition hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                  >
                    -
                  </button>
                  <Input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={editQuantity}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, "");
                      onEditQuantityChange(Math.max(1, Number(digits) || 1));
                    }}
                    className="h-10! text-center"
                  />
                  <button
                    type="button"
                    onClick={() => onEditQuantityChange(editQuantity + 1)}
                    className="h-10 rounded-lg border border-gray-300 text-lg font-semibold text-gray-700 transition hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                  >
                    +
                  </button>
                </div>
              </section>

              <section className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm dark:border-gray-700 dark:bg-gray-800">
                <div className="flex justify-between">
                  <span className="text-gray-500 dark:text-gray-400">Base Price</span>
                  <span>LKR {(baseItemPrice * editQuantity).toFixed(2)}</span>
                </div>
                <div className="mt-1 flex justify-between">
                  <span className="text-gray-500 dark:text-gray-400">Add-ons</span>
                  <span>LKR {(selectedAddonsTotal * editQuantity).toFixed(2)}</span>
                </div>
                <div className="mt-1 flex justify-between">
                  <span className="text-gray-500 dark:text-gray-400">Discount</span>
                  <span>- LKR {itemDiscountPreview.toFixed(2)}</span>
                </div>
                <div className="mt-2 flex justify-between border-t border-gray-200 pt-2 text-base font-semibold dark:border-gray-700">
                  <span>Total</span>
                  <span className="text-brand-600 dark:text-brand-400">LKR {itemNetTotal.toFixed(2)}</span>
                </div>
              </section>

              <div className="hidden justify-end gap-2 lg:flex">
                <Button type="button" size="sm" variant="outline" onClick={handleCloseItemOptionsModal}>
                  Cancel
                </Button>
                <Button type="button" size="sm" onClick={editingItemLineId ? onConfirmItemEdit : onConfirmItemOptions}>
                  {editingItemLineId ? "Update Item" : "Add to Order"}
                </Button>
              </div>
            </aside>
          </div>

          <div className="sticky bottom-0 z-10 border-t border-gray-200 bg-white/95 px-4 py-2 backdrop-blur dark:border-gray-700 dark:bg-gray-900/95 lg:hidden">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">Total</p>
                <p className="text-base font-semibold text-gray-800 dark:text-gray-100">LKR {itemNetTotal.toFixed(2)}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" size="sm" variant="outline" onClick={handleCloseItemOptionsModal}>
                  Cancel
                </Button>
                <Button type="button" size="sm" onClick={editingItemLineId ? onConfirmItemEdit : onConfirmItemOptions}>
                  {editingItemLineId ? "Update Item" : "Add to Order"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </Modal>

      <Modal isOpen={isPaymentModalOpen} onClose={onClosePaymentModal} className="mx-4 max-w-md p-5 dark:bg-gray-900">
        <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Payment</h3>
        <p className="mt-1 text-sm font-semibold text-gray-800 dark:text-gray-100">Total: LKR {total.toFixed(2)}</p>
        <div className="mt-4 space-y-2">
          {paymentRows.map((row) => (
            <div key={row.id} className="grid grid-cols-[140px_1fr_auto] items-center gap-2">
              <select
                value={row.method}
                onChange={(event) => {
                  const method = event.target.value as PaymentMethod;
                  setPaymentRows((prev) => prev.map((entry) => (entry.id === row.id ? { ...entry, method } : entry)));
                }}
                className="h-10 rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
              >
                {(["CASH", "CARD", "BANK_TRANSFER", "CREDIT"] as PaymentMethod[]).map((method) => (
                  <option key={method} value={method}>
                    {method.replace("_", " ")}
                  </option>
                ))}
              </select>
              <Input
                type="number"
                min="0"
                step={0.01}
                value={row.amount}
                onChange={(event) => {
                  const amount = event.target.value;
                  setPaymentRows((prev) => prev.map((entry) => (entry.id === row.id ? { ...entry, amount } : entry)));
                }}
                placeholder="Amount"
                className="h-10!"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPaymentRows((prev) => prev.filter((entry) => entry.id !== row.id))}
                disabled={paymentRows.length === 1 || isSubmitting}
              >
                Remove
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setPaymentRows((prev) => {
                const usedMethods = prev.map((r) => r.method);
                const order: PaymentMethod[] = ["CASH", "CARD", "BANK_TRANSFER", "CREDIT"];
                const nextMethod = order.find((m) => !usedMethods.includes(m)) || "CASH";
                
                return [
                  ...prev,
                  {
                    id: globalThis.crypto?.randomUUID?.() ?? `pay-${Date.now()}-${prev.length + 1}`,
                    method: nextMethod,
                    amount: Math.max(0, total - prev.reduce((sum, row) => {
                      const parsed = Number(row.amount);
                      return sum + (Number.isFinite(parsed) ? Math.max(parsed, 0) : 0);
                    }, 0)).toFixed(2),
                  },
                ];
              })
            }
            disabled={isSubmitting || paymentRows.length >= 4}
          >
            + Add Payment Method
          </Button>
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

      <Modal isOpen={isReceiptPreviewModalOpen} onClose={onCloseReceiptPreviewModal} className="mx-4 max-w-5xl p-5 dark:bg-gray-900">
        <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Receipt Print Preview</h3>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Review the receipt and print without leaving the POS screen.</p>

        <div className="mt-4 h-[65vh] overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
          {isPreparingReceiptPreview ? (
            <div className="flex h-full items-center justify-center text-sm text-gray-500 dark:text-gray-400">Preparing receipt preview...</div>
          ) : receiptPreviewHtml.trim() ? (
            <iframe
              ref={receiptPreviewFrameRef}
              title="Receipt print preview"
              srcDoc={receiptPreviewHtml}
              className="h-full w-full"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-gray-500 dark:text-gray-400">Receipt preview is not available.</div>
          )}
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCloseReceiptPreviewModal}>
            Close
          </Button>
          <Button
            type="button"
            onClick={handlePrintReceiptPreview}
            disabled={isPreparingReceiptPreview || !receiptPreviewHtml.trim()}
          >
            Print
          </Button>
        </div>
      </Modal>
    </>
  );
}
