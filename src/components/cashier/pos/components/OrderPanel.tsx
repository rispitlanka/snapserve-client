import Input from "@/components/form/input/InputField";
import Button from "@/components/ui/button/Button";
import { Modal } from "@/components/ui/modal";
import { useMemo, useState } from "react";
import { computeOrderItemDiscountAmount, computeOrderItemNetTotal } from "../state/pos.selectors";
import type { ActiveDraftOrder, DiscountType, OrderType } from "../state/pos.types";
import type { CustomerChoice, OrderItem } from "../types";

type OrderPanelProps = {
  activeOrder: ActiveDraftOrder | null;
  orderItems: OrderItem[];
  subtotal: number;
  discountType: DiscountType;
  discountPercent: number;
  discountFixedAmount: number;
  discountAmount: number;
  vatAmount: number;
  total: number;
  isHydrated: boolean;
  isSubmitting: boolean;
  isPrintingKot: boolean;
  orderType: OrderType;
  resolvedRegisterId: string;
  selectedCustomer: CustomerChoice | null;
  customers: CustomerChoice[];
  deliveryCustomerName: string;
  deliveryCustomerMobile: string;
  deliveryAddress: string;
  onDeliveryCustomerNameChange: (value: string) => void;
  onDeliveryCustomerMobileChange: (value: string) => void;
  onDeliveryAddressChange: (value: string) => void;
  onUpdateQty: (lineId: string, delta: number) => void;
  onUpdateItemDetails: (
    lineId: string,
    next: { quantity: number; price: number; itemDiscountType: "PERCENT" | "AMOUNT"; itemDiscountPercent: number; itemDiscountAmount: number }
  ) => void;
  onOpenDiscountModal: () => void;
  onPrintKOT: () => void;
  onPrintBill: () => void;
  onSaveDraft: () => void;
  onClearOrder: () => void;
  onOpenPaymentModal: () => void;
};

export default function OrderPanel(props: OrderPanelProps) {
  const {
    activeOrder,
    orderItems,
    subtotal,
    discountType,
    discountPercent,
    discountFixedAmount,
    discountAmount,
    vatAmount,
    total,
    isHydrated,
    isSubmitting,
    isPrintingKot,
    orderType,
    resolvedRegisterId,
    selectedCustomer,
    customers,
    deliveryCustomerName,
    deliveryCustomerMobile,
    deliveryAddress,
    onDeliveryCustomerNameChange,
    onDeliveryCustomerMobileChange,
    onDeliveryAddressChange,
    onUpdateQty,
    onUpdateItemDetails,
    onOpenDiscountModal,
    onPrintKOT,
    onPrintBill,
    onSaveDraft,
    onClearOrder,
    onOpenPaymentModal,
  } = props;
  const discountLabel =
    discountAmount <= 0
      ? "Discount"
      : discountType === "PERCENT"
        ? `Discount (${discountPercent}%)`
        : `Discount (LKR ${discountFixedAmount.toFixed(2)})`;
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [editQtyInput, setEditQtyInput] = useState("1");
  const [editPriceInput, setEditPriceInput] = useState("0");
  const [editDiscountType, setEditDiscountType] = useState<"PERCENT" | "AMOUNT">("PERCENT");
  const [editDiscountInput, setEditDiscountInput] = useState("0");

  const editingItem = useMemo(
    () => (editingLineId ? orderItems.find((item) => item.lineId === editingLineId) ?? null : null),
    [editingLineId, orderItems]
  );

  const openEditor = (item: OrderItem) => {
    setEditingLineId(item.lineId);
    setEditQtyInput(String(item.quantity));
    setEditPriceInput(item.price.toFixed(2));
    const type = item.itemDiscountType ?? "PERCENT";
    setEditDiscountType(type);
    setEditDiscountInput(String(type === "AMOUNT" ? item.itemDiscountAmount ?? 0 : item.itemDiscountPercent ?? 0));
  };

  const closeEditor = () => {
    setEditingLineId(null);
    setEditQtyInput("1");
    setEditPriceInput("0");
    setEditDiscountType("PERCENT");
    setEditDiscountInput("0");
  };

  const editingPreview = useMemo(() => {
    const qty = Number(editQtyInput);
    const price = Number(editPriceInput);
    const discountValue = Number(editDiscountInput);
    const safeQty = Number.isFinite(qty) ? Math.max(1, Math.floor(qty)) : 1;
    const safePrice = Number.isFinite(price) ? Math.max(price, 0) : 0;
    const safeDiscount = Number.isFinite(discountValue) ? Math.max(discountValue, 0) : 0;
    const fakeItem: OrderItem = {
      ...(editingItem ?? ({} as OrderItem)),
      price: safePrice,
      quantity: safeQty,
      itemDiscountType: editDiscountType,
      itemDiscountPercent: editDiscountType === "PERCENT" ? Math.min(safeDiscount, 100) : 0,
      itemDiscountAmount: editDiscountType === "AMOUNT" ? safeDiscount : 0,
    };
    const lineGross = safePrice * safeQty;
    const discount = computeOrderItemDiscountAmount(fakeItem);
    const net = computeOrderItemNetTotal(fakeItem);
    return { lineGross, discount, net };
  }, [editDiscountInput, editDiscountType, editPriceInput, editQtyInput, editingItem]);

  const saveItemEdit = () => {
    if (!editingItem) return;
    const qty = Number(editQtyInput);
    const price = Number(editPriceInput);
    const discountValue = Number(editDiscountInput);
    if (!Number.isFinite(qty) || qty <= 0) return;
    if (!Number.isFinite(price) || price < 0) return;
    if (!Number.isFinite(discountValue) || discountValue < 0) return;

    onUpdateItemDetails(editingItem.lineId, {
      quantity: Math.floor(qty),
      price,
      itemDiscountType: editDiscountType,
      itemDiscountPercent: editDiscountType === "PERCENT" ? Math.min(discountValue, 100) : 0,
      itemDiscountAmount: editDiscountType === "AMOUNT" ? discountValue : 0,
    });
    closeEditor();
  };

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-base font-semibold">Current Order {activeOrder ? `- ${activeOrder.label}` : ""}</h2>
        <span className="rounded-full bg-brand-500/15 px-2 py-1 text-xs text-brand-500">{orderItems.length} items</span>
      </div>
      {selectedCustomer ? (
        <div className="mb-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-xs text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-300">
          Customer: <span className="font-semibold">{selectedCustomer.name}</span>
          {selectedCustomer.mobileNumber ? ` (${selectedCustomer.mobileNumber})` : ""}
        </div>
      ) : null}

      <div className="max-h-[calc(100vh-390px)] space-y-2 overflow-y-auto">
        {orderItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-gray-300 p-5 text-center text-sm text-gray-500 dark:border-gray-700">
            No items in order
          </div>
        ) : (
          orderItems.map((item) => {
            const lineDiscount = computeOrderItemDiscountAmount(item);
            const lineNet = computeOrderItemNetTotal(item);
            return (
            <div
              key={item.lineId}
              role="button"
              tabIndex={0}
              onClick={() => openEditor(item)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  openEditor(item);
                }
              }}
              className="w-full rounded-lg border border-gray-200 bg-gray-50 p-2.5 text-left transition hover:border-brand-300 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-brand-500/40"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-medium">{item.name}</p>
                <button
                  type="button"
                  className="text-xs text-error-500"
                  onClick={(event) => {
                    event.stopPropagation();
                    onUpdateQty(item.lineId, -999);
                  }}
                >
                  Remove
                </button>
              </div>
              {item.variantName || (item.addons?.length ?? 0) > 0 ? (
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  {item.variantName ? item.variantName : "Default"}
                  {(item.addons?.length ?? 0) > 0 ? ` | + ${item.addons?.map((addon) => addon.name).join(", ")}` : ""}
                </p>
              ) : null}
              <div className="mt-2 flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                <span>
                  Qty {item.quantity} x LKR {item.price.toFixed(2)}
                </span>
                <span className="text-sm font-semibold text-gray-700 dark:text-gray-200">LKR {lineNet.toFixed(2)}</span>
              </div>
              {lineDiscount > 0 ? <p className="mt-1 text-[11px] text-error-500">Item discount: -LKR {lineDiscount.toFixed(2)}</p> : null}
            </div>
          )})
        )}
      </div>

      <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="mb-1 flex justify-between">
          <span className="text-gray-500 dark:text-gray-400">Subtotal</span>
          <span>LKR {subtotal.toFixed(2)}</span>
        </div>
        <div className="mb-1 flex justify-between text-error-500">
          <span>{discountLabel}</span>
          <span>-LKR {discountAmount.toFixed(2)}</span>
        </div>
        {/* <div className="mb-1 flex justify-between">
          <span className="text-gray-500 dark:text-gray-400">VAT (5%)</span>
          <span>LKR {vatAmount.toFixed(2)}</span>
        </div> */}
        <div className="mt-2 flex justify-between border-t border-gray-200 pt-2 text-lg font-bold dark:border-gray-700">
          <span>Total</span>
          <span className="text-brand-600 dark:text-brand-400">LKR {total.toFixed(2)}</span>
        </div>
      </div>

      {orderType === "DELIVERY" ? (
        <div className="mt-3 space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Delivery Details</p>
          <Input
            list="delivery-customer-name-options"
            type="text"
            value={deliveryCustomerName}
            onChange={(e) => onDeliveryCustomerNameChange(e.target.value)}
            placeholder="Customer name or choose from customers"
            autoComplete="off"
            className="h-10!"
          />
          <Input
            type="tel"
            value={deliveryCustomerMobile}
            onChange={(e) => onDeliveryCustomerMobileChange(e.target.value)}
            placeholder="Customer mobile number"
            className="h-10!"
          />
          <Input
            type="text"
            value={deliveryAddress}
            onChange={(e) => onDeliveryAddressChange(e.target.value)}
            placeholder="Delivery address"
            className="h-10!"
          />
          <datalist id="delivery-customer-name-options">
            {customers.map((customer) => (
              <option key={customer.id} value={customer.name} label={`${customer.mobileNumber}${customer.address ? ` | ${customer.address}` : ""}`} />
            ))}
          </datalist>
        </div>
      ) : null}

      <div className="mt-3 grid grid-cols-3 gap-2">
        <Button
          size="sm"
          variant="outline"
          className="border-gray-300 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
          onClick={onOpenDiscountModal}
        >
          Discount
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="border-gray-300 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
          onClick={onPrintKOT}
          disabled={!isHydrated || orderItems.length === 0 || isSubmitting || isPrintingKot}
        >
          {isPrintingKot ? "Printing..." : "KOT"}
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="border-gray-300 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
          onClick={onPrintBill}
          disabled={!isHydrated || orderItems.length === 0 || isSubmitting}
        >
          Print
        </Button>
      </div>

      {!resolvedRegisterId && orderType !== "DINEIN" ? (
        <div className="mt-2 rounded-lg border border-warning-300 bg-warning-50 px-3 py-2 text-xs text-warning-700 dark:border-warning-500/40 dark:bg-warning-500/10 dark:text-warning-400">
          No register assigned. Select a terminal from the Cashier Dashboard before placing{" "}
          {orderType === "TAKEAWAY" ? "take-away" : "delivery"} orders.
        </div>
      ) : null}

      <div className="mt-2 grid grid-cols-3 gap-2">
        <Button variant="outline" onClick={onSaveDraft} disabled={!isHydrated || orderItems.length === 0 || isSubmitting}>
          Submit
        </Button>
        <Button
          variant="outline"
          className="border-error-500/40 bg-error-500/10 text-error-500"
          onClick={onClearOrder}
          disabled={!isHydrated || orderItems.length === 0 || isSubmitting}
        >
          Clear
        </Button>
        <Button
          className="bg-brand-500 text-white hover:bg-brand-600"
          onClick={onOpenPaymentModal}
          disabled={
            !isHydrated ||
            orderItems.length === 0 ||
            isSubmitting ||
            total <= 0 ||
            (!resolvedRegisterId && orderType !== "DINEIN")
          }
        >
          Pay
        </Button>
      </div>

      <Modal isOpen={Boolean(editingItem)} onClose={closeEditor} className="mx-4 max-w-md p-5 dark:bg-gray-900">
        <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Edit Item</h3>
        {editingItem ? (
          <div className="mt-3 space-y-3">
            <p className="text-sm text-gray-600 dark:text-gray-300">{editingItem.name}</p>
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400">Quantity</label>
              <Input type="number" value={editQtyInput} onChange={(e) => setEditQtyInput(e.target.value)} min="1" />
            </div>
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400">Unit price (LKR)</label>
              <Input type="number" value={editPriceInput} onChange={(e) => setEditPriceInput(e.target.value)} min="0" />
            </div>
            <div>
              <p className="mb-1 text-xs text-gray-500 dark:text-gray-400">Item discount</p>
              <div className="flex rounded-lg border border-gray-200 p-0.5 dark:border-gray-700">
                {(["PERCENT", "AMOUNT"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setEditDiscountType(mode);
                      setEditDiscountInput("0");
                    }}
                    className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition ${
                      editDiscountType === mode ? "bg-brand-500 text-white" : "text-gray-600 dark:text-gray-300"
                    }`}
                  >
                    {mode === "PERCENT" ? "Percent" : "Amount"}
                  </button>
                ))}
              </div>
              <Input
                type="number"
                value={editDiscountInput}
                onChange={(e) => setEditDiscountInput(e.target.value)}
                min="0"
                placeholder={editDiscountType === "PERCENT" ? "Discount %" : "Discount amount"}
                className="mt-2"
              />
            </div>
            <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm dark:border-gray-700 dark:bg-gray-800">
              <div className="flex justify-between">
                <span>Line gross</span>
                <span>LKR {editingPreview.lineGross.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-error-500">
                <span>Discount</span>
                <span>-LKR {editingPreview.discount.toFixed(2)}</span>
              </div>
              <div className="mt-1 flex justify-between font-semibold">
                <span>Line total</span>
                <span>LKR {editingPreview.net.toFixed(2)}</span>
              </div>
            </div>
            <div className="flex justify-between gap-2">
              <Button
                variant="outline"
                className="border-error-500/40 bg-error-500/10 text-error-500"
                onClick={() => {
                  onUpdateQty(editingItem.lineId, -999);
                  closeEditor();
                }}
              >
                Remove
              </Button>
              <div className="flex gap-2">
                <Button variant="outline" onClick={closeEditor}>
                  Cancel
                </Button>
                <Button onClick={saveItemEdit}>Save</Button>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
