import Input from '@/components/form/input/InputField';
import { formatLkr } from '@/lib/format';
import Button from '@/components/ui/button/Button';
import { formatAddonSummary } from '../domain/item-configuration';
import {
  computeOrderItemDiscountAmount,
  computeOrderItemNetTotal,
} from '../state/pos.selectors';
import type {
  ActiveDraftOrder,
  DiscountType,
  OrderType,
} from '../state/pos.types';
import type { CustomerChoice, OrderItem } from '../types';

type OrderPanelProps = {
  activeOrder: ActiveDraftOrder | null;
  orderItems: OrderItem[];
  subtotal: number;
  discountType: DiscountType;
  discountPercent: number;
  discountFixedAmount: number;
  discountAmount: number;
  discountReason: string;
  vatAmount: number;
  total: number;
  isHydrated: boolean;
  isSubmitting: boolean;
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
  onItemEditClick: (item: OrderItem) => void;
  onOpenDiscountModal: () => void;
  onSaveDraft: () => void;
  onPrintKOT: () => void;
  onPrintBill: () => void;
  canPrintKOT: boolean;
  onClearOrder: () => void;
  onOpenPaymentModal: () => void;
  extraCharges?: { reason: string; amount: number }[];
  serviceChargeAmount?: number;
  earnedLoyaltyPoints?: number;
  totalLoyaltyPoints?: number;
  showLoyaltyPoints?: boolean;
  onOpenExtraChargeModal: () => void;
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
    discountReason,
    vatAmount,
    total,
    isHydrated,
    isSubmitting,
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
    onItemEditClick,
    onOpenDiscountModal,
    onSaveDraft,
    onPrintKOT,
    onPrintBill,
    canPrintKOT,
    onClearOrder,
    onOpenPaymentModal,
    extraCharges = [],
    serviceChargeAmount = 0,
    earnedLoyaltyPoints = 0,
    totalLoyaltyPoints = 0,
    showLoyaltyPoints = false,
    onOpenExtraChargeModal,
  } = props;

  const discountLabel =
    discountAmount <= 0
      ? 'Order discount'
      : discountType === 'PERCENT'
        ? `Order discount (${discountPercent}%)`
        : `Order discount (${formatLkr(discountFixedAmount)})`;

  const displayCustomerName =
    selectedCustomer?.name?.trim() || deliveryCustomerName.trim();
  const displayCustomerMobile =
    selectedCustomer?.mobileNumber?.trim() || deliveryCustomerMobile.trim();
  const displayCustomerAddress =
    selectedCustomer?.address?.trim() || deliveryAddress.trim();
  const hasCustomerDetails =
    Boolean(displayCustomerName) ||
    Boolean(displayCustomerMobile) ||
    Boolean(displayCustomerAddress);

  return (
    <section className="flex h-full max-h-[calc(100dvh-6rem)] min-h-0 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
      <div className="shrink-0">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="truncate text-base font-semibold">
            Current Order {activeOrder ? `- ${activeOrder.label}` : ''}
          </h2>
          <span className="shrink-0 rounded-full bg-brand-500/15 px-2.5 py-1 text-xs font-medium text-brand-500">
            {orderItems.length} items
          </span>
        </div>
        {hasCustomerDetails ? (
          <div className="mb-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-xs text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-300">
            <p>
              Customer:{' '}
              <span className="font-semibold">
                {displayCustomerName || '—'}
              </span>
            </p>
            {displayCustomerMobile ? (
              <p className="mt-0.5">Tel: {displayCustomerMobile}</p>
            ) : null}
            {displayCustomerAddress ? (
              <p className="mt-0.5">Address: {displayCustomerAddress}</p>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-0.5">
        {orderItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-gray-300 p-5 text-center text-sm text-gray-500 dark:border-gray-700">
            No items in order
          </div>
        ) : (
          orderItems.map((item) => {
            const lineDiscount = computeOrderItemDiscountAmount(item);
            const lineNet = computeOrderItemNetTotal(item);
            const addonText = item.addons?.length
              ? formatAddonSummary(item.addons)
              : '';
            return (
              <div
                key={item.lineId}
                className="w-full rounded-lg border border-gray-200 bg-gray-50 p-3 text-left transition hover:border-brand-300 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-brand-500/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onItemEditClick(item)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-sm font-medium">{item.name}</p>
                    {item.variantName || addonText ? (
                      <p className="mt-0.5 line-clamp-2 text-xs text-gray-500 dark:text-gray-400">
                        {item.variantName ? item.variantName : 'Default'}
                        {addonText ? ` | + ${addonText}` : ''}
                      </p>
                    ) : null}
                    {item.notes ? (
                      <p className="mt-0.5 text-xs italic text-gray-500">
                        {item.notes}
                      </p>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    className="shrink-0 text-xs text-error-500 hover:underline"
                    onClick={() => onUpdateQty(item.lineId, -999)}
                  >
                    Remove
                  </button>
                </div>

                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      onClick={() => onUpdateQty(item.lineId, -1)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 text-base font-semibold"
                    >
                      −
                    </button>
                    <span className="min-w-8 text-center text-sm font-semibold">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      onClick={() => onUpdateQty(item.lineId, 1)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 text-base font-semibold"
                    >
                      +
                    </button>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                      {formatLkr(lineNet)}
                    </p>
                    <p className="text-[11px] text-gray-500">
                      @ {formatLkr(item.price)}
                    </p>
                  </div>
                </div>
                {lineDiscount > 0 ? (
                  <p className="mt-1 text-[11px] text-error-500">
                    Item discount: -{formatLkr(lineDiscount)}
                  </p>
                ) : null}
              </div>
            );
          })
        )}

        {orderType === 'DINEIN' && hasCustomerDetails ? (
          <div className="space-y-1 rounded-lg border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Customer
            </p>
            {displayCustomerName ? (
              <p className="text-sm font-medium text-gray-800 dark:text-gray-100">
                {displayCustomerName}
              </p>
            ) : null}
            {displayCustomerMobile ? (
              <p className="text-sm text-gray-600 dark:text-gray-300">
                Tel: {displayCustomerMobile}
              </p>
            ) : null}
            {displayCustomerAddress ? (
              <p className="text-sm text-gray-600 dark:text-gray-300">
                {displayCustomerAddress}
              </p>
            ) : null}
          </div>
        ) : null}

        {orderType === 'DELIVERY' ? (
          <div className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Delivery Details
            </p>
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
                <option
                  key={customer.id}
                  value={customer.name}
                  label={`${customer.mobileNumber}${customer.address ? ` | ${customer.address}` : ''}`}
                />
              ))}
            </datalist>
          </div>
        ) : null}

        {orderType === 'TAKEAWAY' ? (
          <div className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Take-Away Details
            </p>
            <Input
              list="takeaway-customer-name-options"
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
            <datalist id="takeaway-customer-name-options">
              {customers.map((customer) => (
                <option
                  key={customer.id}
                  value={customer.name}
                  label={customer.mobileNumber}
                />
              ))}
            </datalist>
          </div>
        ) : null}
      </div>

      <div className="mt-2 shrink-0 space-y-2 border-t border-gray-200 pt-2 dark:border-gray-700">
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm dark:border-gray-700 dark:bg-gray-800">
          <div className="mb-1 flex justify-between">
            <span className="text-gray-500 dark:text-gray-400">Subtotal</span>
            <span>{formatLkr(subtotal)}</span>
          </div>
          {discountAmount > 0 ? (
            <div className="mb-1 flex justify-between text-error-500">
              <span>{discountLabel}</span>
              <span>-{formatLkr(discountAmount)}</span>
            </div>
          ) : null}
          {discountReason ? (
            <p className="mb-1 text-xs text-gray-500 dark:text-gray-400">
              Reason: {discountReason}
            </p>
          ) : null}
          {vatAmount > 0 ? (
            <div className="mb-1 flex justify-between">
              <span className="text-gray-500 dark:text-gray-400">VAT</span>
              <span>{formatLkr(vatAmount)}</span>
            </div>
          ) : null}
          {serviceChargeAmount > 0 ? (
            <div className="mb-1 flex justify-between">
              <span className="text-gray-500 dark:text-gray-400">
                Service Charge
              </span>
              <span>{formatLkr(serviceChargeAmount)}</span>
            </div>
          ) : null}
          {extraCharges.length > 0 ? (
            <div className="mb-1 border-t border-gray-200 pt-1 mt-1 dark:border-gray-700">
              <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                Extra Charges
              </span>
              {extraCharges.map((ec, idx) => (
                <div
                  key={idx}
                  className="flex justify-between pl-2 text-xs text-gray-600 dark:text-gray-300"
                >
                  <span>{ec.reason}</span>
                  <span>{formatLkr(ec.amount)}</span>
                </div>
              ))}
            </div>
          ) : null}
          {showLoyaltyPoints ? (
            <div className="mb-1 rounded-md border border-brand-200 bg-brand-50 px-2 py-1.5 text-xs text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-300">
              <p>
                You earn{' '}
                <span className="font-semibold">{earnedLoyaltyPoints}</span>{' '}
                point{earnedLoyaltyPoints === 1 ? '' : 's'} today
              </p>
              <p className="mt-0.5">
                Total points:{' '}
                <span className="font-semibold">{totalLoyaltyPoints}</span>
              </p>
            </div>
          ) : null}
          <div className="mt-2 flex justify-between border-t border-gray-200 pt-2 text-lg font-bold dark:border-gray-700">
            <span>Total</span>
            <span className="text-brand-600 dark:text-brand-400">
              {formatLkr(total)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-10 border-gray-300 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
            onClick={onOpenDiscountModal}
            disabled={orderItems.length === 0}
          >
            Discount
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-10 border-gray-300 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
            onClick={onOpenExtraChargeModal}
            disabled={orderItems.length === 0}
          >
            Extra Charge
          </Button>
        </div>

        {!resolvedRegisterId && orderType !== 'DINEIN' ? (
          <div className="rounded-lg border border-warning-300 bg-warning-50 px-3 py-2 text-xs text-warning-700 dark:border-warning-500/40 dark:bg-warning-500/10 dark:text-warning-400">
            No register assigned. Select a terminal from the Cashier Dashboard
            before placing {orderType === 'TAKEAWAY' ? 'take-away' : 'delivery'}{' '}
            orders.
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          <Button
            className="min-h-10"
            variant="outline"
            onClick={onSaveDraft}
            disabled={!isHydrated || orderItems.length === 0 || isSubmitting}
          >
            Submit
          </Button>
          <Button
            className="min-h-10"
            variant="outline"
            onClick={onPrintKOT}
            disabled={
              !isHydrated ||
              orderItems.length === 0 ||
              isSubmitting ||
              !canPrintKOT
            }
          >
            Print KOT
          </Button>
          <Button
            className="min-h-10"
            variant="outline"
            onClick={onPrintBill}
            disabled={!isHydrated || orderItems.length === 0 || isSubmitting}
          >
            Print Bill
          </Button>
          <Button
            className="min-h-10 border-error-500/40 bg-error-500/10 text-error-500"
            variant="outline"
            onClick={onClearOrder}
            disabled={!isHydrated || orderItems.length === 0 || isSubmitting}
          >
            Clear
          </Button>
          <Button
            className="col-span-2 min-h-12 bg-brand-500 text-base text-white hover:bg-brand-600"
            onClick={onOpenPaymentModal}
            disabled={
              !isHydrated ||
              orderItems.length === 0 ||
              isSubmitting ||
              total <= 0 ||
              (!resolvedRegisterId && orderType !== 'DINEIN')
            }
          >
            Pay
          </Button>
        </div>
      </div>
    </section>
  );
}
