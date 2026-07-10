import Input from '@/components/form/input/InputField';
import { formatLkr } from '@/lib/format';
import Button from '@/components/ui/button/Button';
import IconActionButton from '@/components/ui/button/IconActionButton';
import { useState } from 'react';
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

type OrderLineUnitPriceInputProps = {
  lineId: string;
  price: number;
  disabled?: boolean;
  onCommit: (lineId: string, price: number) => void;
};

function OrderLineUnitPriceInput({
  lineId,
  price,
  disabled = false,
  onCommit,
}: OrderLineUnitPriceInputProps) {
  // Remount via `key` on the parent when lineId/price change from outside.
  const [draft, setDraft] = useState(String(price));

  const commit = () => {
    const parsed = Number(draft);
    if (Number.isFinite(parsed) && parsed >= 0) {
      onCommit(lineId, parsed);
      return;
    }
    setDraft(String(price));
  };

  return (
    <input
      type="number"
      min={0}
      step={0.01}
      value={draft}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      aria-label="Unit price"
      className="min-w-0 flex-1 border-0 bg-transparent py-0 text-right text-sm font-semibold tabular-nums text-gray-900 outline-none focus:ring-0 disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-100 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
    />
  );
}

type OrderLineQtyStepperProps = {
  quantity: number;
  lineId: string;
  disabled?: boolean;
  onUpdateQty: (lineId: string, delta: number) => void;
};

function OrderLineQtyStepper({
  quantity,
  lineId,
  disabled = false,
  onUpdateQty,
}: OrderLineQtyStepperProps) {
  const buttonClass =
    'flex h-7 w-7 items-center justify-center text-sm font-semibold text-gray-600 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-300 dark:hover:bg-white/10';

  return (
    <div
      className="flex shrink-0 items-center overflow-hidden rounded-md border border-gray-200 bg-white dark:border-gray-600 dark:bg-gray-800"
      aria-label="Quantity"
    >
      <button
        type="button"
        aria-label="Decrease quantity"
        disabled={disabled || quantity <= 1}
        onClick={() => onUpdateQty(lineId, -1)}
        className={`${buttonClass} border-r border-gray-200 dark:border-gray-600`}
      >
        −
      </button>
      <span className="min-w-7 px-1 text-center text-xs font-bold tabular-nums text-gray-900 dark:text-gray-100">
        {quantity}
      </span>
      <button
        type="button"
        aria-label="Increase quantity"
        disabled={disabled}
        onClick={() => onUpdateQty(lineId, 1)}
        className={`${buttonClass} border-l border-gray-200 dark:border-gray-600`}
      >
        +
      </button>
    </div>
  );
}

type OrderLineCardProps = {
  item: OrderItem;
  isSubmitting: boolean;
  onItemEditClick: (item: OrderItem) => void;
  onUpdateQty: (lineId: string, delta: number) => void;
  onUpdateItemPrice: (lineId: string, price: number) => void;
};

function OrderLineCard({
  item,
  isSubmitting,
  onItemEditClick,
  onUpdateQty,
  onUpdateItemPrice,
}: OrderLineCardProps) {
  const lineDiscount = computeOrderItemDiscountAmount(item);
  const lineNet = computeOrderItemNetTotal(item);
  const addonText = item.addons?.length ? formatAddonSummary(item.addons) : '';
  const hasVariantOrAddons = Boolean(item.variantName || addonText);

  return (
    <article className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm transition hover:border-brand-300 hover:shadow-md dark:border-gray-700 dark:bg-gray-800/80 dark:hover:border-brand-500/40">
      <div className="flex items-start gap-2 p-3 pb-2">
        <button
          type="button"
          onClick={() => onItemEditClick(item)}
          disabled={isSubmitting}
          className="group -mx-1 min-w-0 flex-1 rounded-lg px-1 py-0.5 text-left transition enabled:hover:bg-brand-50/80 enabled:dark:hover:bg-brand-500/10"
        >
          <p className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100">
            {item.name}
          </p>
          <p className="mt-0.5 text-[11px] text-gray-400 group-hover:text-brand-500 dark:group-hover:text-brand-400">
            Tap to customize
          </p>
        </button>
        <IconActionButton
          action="delete"
          label="Remove item"
          disabled={isSubmitting}
          onClick={() => onUpdateQty(item.lineId, -999)}
          className="shrink-0"
        />
      </div>

      <div className="flex items-center gap-2 px-3 pb-2">
        <OrderLineQtyStepper
          quantity={item.quantity}
          lineId={item.lineId}
          disabled={isSubmitting}
          onUpdateQty={onUpdateQty}
        />
        {hasVariantOrAddons ? (
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
            {item.variantName ? (
              <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium leading-5 text-gray-600 dark:bg-gray-700 dark:text-gray-300">
                {item.variantName}
              </span>
            ) : null}
            {addonText ? (
              <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium leading-5 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
                + {addonText}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      {item.notes?.trim() ? (
        <p className="px-3 pb-2 text-xs italic text-gray-500 dark:text-gray-400">
          {item.notes}
        </p>
      ) : null}

      <div className="mx-3 mb-3 grid grid-cols-[1fr_auto] items-end gap-3 border-t border-gray-100 pt-2.5 dark:border-gray-700">
        <div className="min-w-0">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
            Unit price
          </p>
          <div className="flex h-9 items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-2.5 dark:border-gray-600 dark:bg-gray-900/60">
            <span className="shrink-0 text-xs font-medium text-gray-400">
              LKR
            </span>
            <OrderLineUnitPriceInput
              key={`${item.lineId}-${item.price}`}
              lineId={item.lineId}
              price={item.price}
              disabled={isSubmitting}
              onCommit={onUpdateItemPrice}
            />
          </div>
        </div>

        <div className="shrink-0 text-right">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
            Line total
          </p>
          <p className="text-base font-bold tabular-nums text-brand-600 dark:text-brand-400">
            {formatLkr(lineNet)}
          </p>
          {item.quantity > 1 ? (
            <p className="text-[10px] tabular-nums text-gray-500">
              {item.quantity} × {formatLkr(item.price)}
            </p>
          ) : null}
        </div>
      </div>

      {lineDiscount > 0 ? (
        <p className="border-t border-gray-100 px-3 py-2 text-[11px] text-error-500 dark:border-gray-700">
          Item discount: −{formatLkr(lineDiscount)}
        </p>
      ) : null}
    </article>
  );
}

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
  onUpdateItemPrice: (lineId: string, price: number) => void;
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
    onUpdateItemPrice,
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

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain pr-0.5">
        {orderItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-gray-300 p-5 text-center text-sm text-gray-500 dark:border-gray-700">
            No items in order
          </div>
        ) : (
          orderItems.map((item) => (
            <OrderLineCard
              key={item.lineId}
              item={item}
              isSubmitting={isSubmitting}
              onItemEditClick={onItemEditClick}
              onUpdateQty={onUpdateQty}
              onUpdateItemPrice={onUpdateItemPrice}
            />
          ))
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
