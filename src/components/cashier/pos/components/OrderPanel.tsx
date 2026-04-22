import Button from "@/components/ui/button/Button";
import type { ActiveDraftOrder, OrderType } from "../state/pos.types";
import type { OrderItem } from "../types";

type OrderPanelProps = {
  activeOrder: ActiveDraftOrder | null;
  orderItems: OrderItem[];
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  vatAmount: number;
  total: number;
  isHydrated: boolean;
  isSubmitting: boolean;
  orderType: OrderType;
  resolvedRegisterId: string;
  selectedWaiterId: string;
  onUpdateQty: (lineId: string, delta: number) => void;
  onOpenDiscountModal: () => void;
  onSaveDraft: () => void;
  onClearOrder: () => void;
  onOpenPaymentModal: () => void;
};

export default function OrderPanel(props: OrderPanelProps) {
  const {
    activeOrder,
    orderItems,
    subtotal,
    discountPercent,
    discountAmount,
    vatAmount,
    total,
    isHydrated,
    isSubmitting,
    orderType,
    resolvedRegisterId,
    selectedWaiterId,
    onUpdateQty,
    onOpenDiscountModal,
    onSaveDraft,
    onClearOrder,
    onOpenPaymentModal,
  } = props;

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
                <p className="text-sm font-semibold">₹{(item.price * item.quantity).toFixed(2)}</p>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm dark:border-gray-700 dark:bg-gray-800">
        <div className="mb-1 flex justify-between">
          <span className="text-gray-500 dark:text-gray-400">Subtotal</span>
          <span>₹{subtotal.toFixed(2)}</span>
        </div>
        <div className="mb-1 flex justify-between text-error-500">
          <span>Discount ({discountPercent}%)</span>
          <span>-₹{discountAmount.toFixed(2)}</span>
        </div>
        <div className="mb-1 flex justify-between">
          <span className="text-gray-500 dark:text-gray-400">VAT (5%)</span>
          <span>₹{vatAmount.toFixed(2)}</span>
        </div>
        <div className="mt-2 flex justify-between border-t border-gray-200 pt-2 text-lg font-bold dark:border-gray-700">
          <span>Total</span>
          <span className="text-brand-600 dark:text-brand-400">₹{total.toFixed(2)}</span>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <Button
          size="sm"
          variant="outline"
          className="border-gray-300 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
          onClick={onOpenDiscountModal}
        >
          % Discount
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="border-gray-300 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
          disabled
        >
          KOT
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
          Clear Order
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
          Pay ₹{total.toFixed(2)}
        </Button>
      </div>
    </section>
  );
}
