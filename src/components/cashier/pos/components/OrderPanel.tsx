import Button from "@/components/ui/button/Button";
import type { ActiveDraftOrder, DiscountType, OrderType } from "../state/pos.types";
import type { OrderItem } from "../types";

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
  selectedWaiterId: string;
  onUpdateQty: (lineId: string, delta: number) => void;
  onUpdateItemPrice: (lineId: string, nextPrice: number) => void;
  onOpenDiscountModal: () => void;
  onPrintKOT: () => void;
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
    selectedWaiterId,
    onUpdateQty,
    onUpdateItemPrice,
    onOpenDiscountModal,
    onPrintKOT,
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
  const handlePriceCommit = (lineId: string, rawValue: string): string => {
    const orderItem = orderItems.find((row) => row.lineId === lineId);
    if (!orderItem) return "0.00";
    const parsed = Number(rawValue.trim());
    if (!Number.isFinite(parsed) || parsed < 0) {
      return orderItem.price.toFixed(2);
    }
    const nextPrice = Number(parsed.toFixed(2));
    if (Math.abs(orderItem.price - nextPrice) > 0.0001) {
      onUpdateItemPrice(lineId, nextPrice);
    }
    return nextPrice.toFixed(2);
  };

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-base font-semibold">Current Order {activeOrder ? `- ${activeOrder.label}` : ""}</h2>
        <span className="rounded-full bg-brand-500/15 px-2 py-1 text-xs text-brand-500">{orderItems.length} items</span>
      </div>

      <div className="max-h-[calc(100vh-390px)] space-y-2 overflow-y-auto">
        {orderItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-gray-300 p-5 text-center text-sm text-gray-500 dark:border-gray-700">
            No items in order
          </div>
        ) : (
          orderItems.map((item) => (
            <div key={item.lineId} className="rounded-lg border border-gray-200 bg-gray-50 p-2.5 dark:border-gray-700 dark:bg-gray-800">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-medium">{item.name}</p>
                <button type="button" className="text-xs text-error-500" onClick={() => onUpdateQty(item.lineId, -999)}>
                  Remove
                </button>
              </div>
              {item.variantName || (item.addons?.length ?? 0) > 0 ? (
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  {item.variantName ? item.variantName : "Default"}
                  {(item.addons?.length ?? 0) > 0 ? ` | + ${item.addons?.map((addon) => addon.name).join(", ")}` : ""}
                </p>
              ) : null}
              <div className="mt-2 flex items-center justify-between">
                <div className="inline-flex items-center gap-1 rounded-md border border-gray-300 px-1 py-0.5 dark:border-gray-700">
                  <button type="button" onClick={() => onUpdateQty(item.lineId, -1)} className="px-2 text-sm">
                    -
                  </button>
                  <span className="w-6 text-center text-sm">{item.quantity}</span>
                  <button type="button" onClick={() => onUpdateQty(item.lineId, 1)} className="px-2 text-sm">
                    +
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-xs text-gray-500 dark:text-gray-400" htmlFor={`item-price-${item.lineId}`}>
                    Unit LKR
                  </label>
                  <input
                    id={`item-price-${item.lineId}`}
                    type="text"
                    inputMode="decimal"
                    defaultValue={item.price.toFixed(2)}
                    onBlur={(event) => {
                      event.currentTarget.value = handlePriceCommit(item.lineId, event.currentTarget.value);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.currentTarget.blur();
                      }
                    }}
                    className="h-8 w-24 rounded-md border border-gray-300 bg-white px-2 text-right text-sm text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
                  />
                  <p className="w-20 text-right text-sm font-semibold">LKR {(item.price * item.quantity).toFixed(2)}</p>
                </div>
              </div>
            </div>
          ))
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
        <div className="mb-1 flex justify-between">
          <span className="text-gray-500 dark:text-gray-400">VAT (5%)</span>
          <span>LKR {vatAmount.toFixed(2)}</span>
        </div>
        <div className="mt-2 flex justify-between border-t border-gray-200 pt-2 text-lg font-bold dark:border-gray-700">
          <span>Total</span>
          <span className="text-brand-600 dark:text-brand-400">LKR {total.toFixed(2)}</span>
        </div>
      </div>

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
          disabled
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
            (!resolvedRegisterId && orderType !== "DINEIN") ||
            (orderType === "DINEIN" && !selectedWaiterId)
          }
        >
          Pay
        </Button>
      </div>
    </section>
  );
}
