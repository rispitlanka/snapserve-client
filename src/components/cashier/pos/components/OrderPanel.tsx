'use client';

import { formatLkr } from '@/lib/format';
import Button from '@/components/ui/button/Button';
import IconActionButton from '@/components/ui/button/IconActionButton';
import SearchableSelect from '@/components/form/SearchableSelect';
import { ChevronDownIcon, ChevronUpIcon } from '@/icons';
import { useCallback, useMemo, useState } from 'react';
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

const TOTALS_OPEN_KEY = 'pos:orderTotalsOpen';

function readTotalsOpen() {
  if (typeof window === 'undefined') return true;
  try {
    const value = window.sessionStorage.getItem(TOTALS_OPEN_KEY);
    if (value === null) return true;
    return value === '1';
  } catch {
    return true;
  }
}

function writeTotalsOpen(open: boolean) {
  try {
    window.sessionStorage.setItem(TOTALS_OPEN_KEY, open ? '1' : '0');
  } catch {
    // Ignore storage failures on locked-down POS browsers.
  }
}

type OrderPanelHeaderActionsProps = {
  openOrdersCount: number;
  ordersButtonLabel: string;
  onViewAllOrders?: () => void;
};

function OrderPanelHeaderActions({
  openOrdersCount,
  ordersButtonLabel,
  onViewAllOrders,
}: OrderPanelHeaderActionsProps) {
  if (!onViewAllOrders) return null;

  return (
    <button
      type="button"
      onClick={onViewAllOrders}
      className="relative inline-flex shrink-0 items-center gap-1 rounded-lg border border-gray-300 bg-white px-2 py-1 text-[11px] font-medium text-gray-700 transition hover:border-brand-300 hover:bg-brand-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:border-brand-500/40 dark:hover:bg-brand-500/10"
    >
      {ordersButtonLabel}
      {openOrdersCount > 0 ? (
        <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-brand-500 px-1 py-0.5 text-[9px] font-semibold text-white">
          {openOrdersCount}
        </span>
      ) : null}
    </button>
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
    'flex h-5 w-5 shrink-0 items-center justify-center text-xs font-semibold text-gray-600 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-300 dark:hover:bg-white/10';

  return (
    <div
      className="inline-flex w-fit shrink-0 items-center overflow-hidden rounded border border-gray-200 bg-white dark:border-gray-600 dark:bg-gray-800"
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
      <span className="min-w-5 px-1 text-center text-[11px] font-bold tabular-nums leading-5 text-gray-900 dark:text-gray-100">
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
};

function OrderLineCard({
  item,
  isSubmitting,
  onItemEditClick,
  onUpdateQty,
}: OrderLineCardProps) {
  const lineDiscount = computeOrderItemDiscountAmount(item);
  const lineNet = computeOrderItemNetTotal(item);
  const addonText = item.addons?.length ? formatAddonSummary(item.addons) : '';
  const metaParts = [
    item.variantName?.trim(),
    addonText ? `+ ${addonText}` : '',
  ].filter(Boolean);

  return (
    <article className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 transition hover:border-brand-300 dark:border-gray-700 dark:bg-gray-800/80 dark:hover:border-brand-500/40">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onItemEditClick(item)}
          disabled={isSubmitting}
          className="min-w-0 flex-1 text-left"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">
              {item.name}
            </p>
            <p className="shrink-0 text-sm font-semibold tabular-nums text-brand-600 dark:text-brand-400">
              {formatLkr(lineNet)}
            </p>
          </div>
          {metaParts.length > 0 ? (
            <p className="mt-0.5 truncate text-[11px] text-gray-500 dark:text-gray-400">
              {metaParts.join(' · ')}
            </p>
          ) : null}
          {item.notes?.trim() ? (
            <p className="mt-0.5 truncate text-[11px] italic text-gray-500">
              {item.notes}
            </p>
          ) : null}
          {lineDiscount > 0 ? (
            <p className="mt-0.5 text-[10px] text-error-500">
              Discount −{formatLkr(lineDiscount)}
              {item.itemDiscountType === 'AMOUNT' &&
              (item.itemDiscountQuantity ?? 1) > 1
                ? ` (${item.itemDiscountQuantity} × ${formatLkr(item.itemDiscountAmount ?? 0)})`
                : ''}
            </p>
          ) : null}
        </button>

        <OrderLineQtyStepper
          quantity={item.quantity}
          lineId={item.lineId}
          disabled={isSubmitting}
          onUpdateQty={onUpdateQty}
        />

        <IconActionButton
          action="delete"
          label="Remove item"
          disabled={isSubmitting}
          onClick={() => onUpdateQty(item.lineId, -999)}
          className="!h-7 !w-7 shrink-0"
        />
      </div>
    </article>
  );
}

type TotalsToggleBarProps = {
  open: boolean;
  total: number;
  onToggle: () => void;
};

/** Side-nav style open/close control for the totals panel. */
function TotalsToggleBar({ open, total, onToggle }: TotalsToggleBarProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls="pos-order-totals-panel"
      title={open ? 'Close totals' : 'Open totals'}
      className="flex h-9 w-full shrink-0 items-center justify-between gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 text-left transition hover:border-brand-300 hover:bg-brand-50 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-brand-500/40 dark:hover:bg-brand-500/10"
    >
      <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-gray-600 dark:text-gray-300">
        {open ? (
          <ChevronDownIcon className="h-4 w-4" />
        ) : (
          <ChevronUpIcon className="h-4 w-4" />
        )}
        {open ? 'Close totals' : 'Open totals'}
      </span>
      <span className="text-sm font-bold tabular-nums text-brand-600 dark:text-brand-400">
        {formatLkr(total)}
      </span>
    </button>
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
  deliveryCustomerName: string;
  deliveryCustomerMobile: string;
  deliveryAddress: string;
  deliveryZones?: Array<{ id: string; name: string; deliveryAmount: number }>;
  deliveryZoneId?: string;
  deliveryZoneName?: string;
  deliveryChargeAmount?: number;
  includeDeliveryChargeInSale?: boolean;
  onDeliveryZoneChange?: (zoneId: string) => void;
  onUpdateQty: (lineId: string, delta: number) => void;
  onItemEditClick: (item: OrderItem) => void;
  onOpenCustomerModal: () => void;
  onClearCustomer?: () => void;
  onOpenDiscountModal: () => void;
  onSaveDraft: () => void;
  onPrintKOT: () => void;
  onPrintBill: () => void;
  canPrintKOT: boolean;
  onClearOrder: () => void;
  onOpenPaymentModal: () => void;
  extraCharges?: { reason: string; amount: number }[];
  serviceChargeAmount?: number;
  onOpenExtraChargeModal: () => void;
  openOrdersCount?: number;
  onViewAllOrders?: () => void;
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
    deliveryCustomerName,
    deliveryCustomerMobile,
    deliveryAddress,
    deliveryZones = [],
    deliveryZoneId = '',
    deliveryZoneName = '',
    deliveryChargeAmount = 0,
    includeDeliveryChargeInSale = true,
    onDeliveryZoneChange,
    onUpdateQty,
    onItemEditClick,
    onOpenCustomerModal,
    onClearCustomer,
    onOpenDiscountModal,
    onSaveDraft,
    onPrintKOT,
    onPrintBill,
    canPrintKOT,
    onClearOrder,
    onOpenPaymentModal,
    extraCharges = [],
    serviceChargeAmount = 0,
    onOpenExtraChargeModal,
    openOrdersCount = 0,
    onViewAllOrders,
  } = props;

  const [totalsOpen, setTotalsOpen] = useState(() => readTotalsOpen());

  const deliveryZoneOptions = useMemo(
    () =>
      deliveryZones.map((zone) => ({
        value: zone.id,
        label: `${zone.name} — ${formatLkr(zone.deliveryAmount)}`,
      })),
    [deliveryZones],
  );

  const toggleTotals = useCallback(() => {
    setTotalsOpen((prev) => {
      const next = !prev;
      writeTotalsOpen(next);
      return next;
    });
  }, []);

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
    orderType === 'DELIVERY'
      ? deliveryZoneName.trim()
      : selectedCustomer?.address?.trim() || deliveryAddress.trim();
  const hasCustomerDetails =
    Boolean(displayCustomerName) ||
    Boolean(displayCustomerMobile) ||
    Boolean(displayCustomerAddress);
  const showCustomerCard =
    hasCustomerDetails || orderType === 'DELIVERY' || orderType === 'TAKEAWAY';

  const canPay =
    isHydrated &&
    orderItems.length > 0 &&
    !isSubmitting &&
    total > 0 &&
    (Boolean(resolvedRegisterId) || orderType === 'DINEIN');

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="shrink-0">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="truncate text-sm font-semibold xl:text-base">
                Current Order {activeOrder ? `- ${activeOrder.label}` : ''}
              </h2>
              <span className="shrink-0 rounded-full bg-brand-500/15 px-2 py-0.5 text-[11px] font-medium text-brand-500 xl:px-2.5 xl:py-1 xl:text-xs">
                {orderItems.length} items
              </span>
            </div>
            <OrderPanelHeaderActions
              openOrdersCount={openOrdersCount}
              ordersButtonLabel={orderType === 'DINEIN' ? 'Tables' : 'Orders'}
              onViewAllOrders={onViewAllOrders}
            />
          </div>
          {showCustomerCard ? (
            <div className="mb-2 flex items-stretch gap-1.5">
              <button
                type="button"
                onClick={onOpenCustomerModal}
                disabled={isSubmitting}
                className="min-w-0 flex-1 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-left text-xs text-brand-700 transition hover:border-brand-300 hover:bg-brand-100/80 disabled:cursor-not-allowed disabled:opacity-60 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-300 dark:hover:border-brand-400/50 dark:hover:bg-brand-500/20"
              >
                {hasCustomerDetails ? (
                  <>
                    <p>
                      Customer:{' '}
                      <span className="font-semibold">
                        {displayCustomerName || '—'}
                      </span>
                    </p>
                    {displayCustomerMobile ? (
                      <p className="mt-0.5">Tel: {displayCustomerMobile}</p>
                    ) : null}
                    {orderType === 'DELIVERY' && displayCustomerAddress ? (
                      <p className="mt-0.5">Zone: {displayCustomerAddress}</p>
                    ) : orderType !== 'DELIVERY' && displayCustomerAddress ? (
                      <p className="mt-0.5">
                        Address: {displayCustomerAddress}
                      </p>
                    ) : null}
                    <p className="mt-1 text-[10px] font-medium text-brand-500/80 dark:text-brand-400/80">
                      Tap to change customer
                    </p>
                  </>
                ) : (
                  <p className="font-medium">
                    {orderType === 'DELIVERY'
                      ? 'Add delivery customer'
                      : 'Add take-away customer'}
                    <span className="mt-0.5 block text-[10px] font-normal text-brand-500/80 dark:text-brand-400/80">
                      Tap to select or create a customer
                    </span>
                  </p>
                )}
              </button>
              {hasCustomerDetails && onClearCustomer ? (
                <button
                  type="button"
                  onClick={onClearCustomer}
                  disabled={isSubmitting}
                  title="Remove customer"
                  aria-label="Remove customer"
                  className="inline-flex shrink-0 items-center justify-center rounded-lg border border-error-300 bg-error-50 px-2.5 text-[11px] font-semibold text-error-600 transition hover:bg-error-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-error-500/40 dark:bg-error-500/10 dark:text-error-400 dark:hover:bg-error-500/20"
                >
                  Remove
                </button>
              ) : null}
            </div>
          ) : null}
          {orderType === 'DELIVERY' ? (
            <div className="mb-2">
              <SearchableSelect
                id="pos-delivery-zone"
                options={deliveryZoneOptions}
                value={deliveryZoneId}
                onChange={(value) => onDeliveryZoneChange?.(value)}
                placeholder="Select delivery zone"
                searchPlaceholder="Search zones..."
                emptyMessage="No delivery zones found."
                disabled={isSubmitting}
              />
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
              />
            ))
          )}
        </div>
      </div>

      <div className="mt-2 shrink-0 space-y-2">
        <TotalsToggleBar
          open={totalsOpen}
          total={total}
          onToggle={toggleTotals}
        />

        <div
          id="pos-order-totals-panel"
          className={`grid transition-[grid-template-rows] duration-200 ease-out ${
            totalsOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
          }`}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="space-y-2 pt-0.5">
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm dark:border-gray-700 dark:bg-gray-800">
                <div className="mb-1 flex justify-between">
                  <span className="text-gray-500 dark:text-gray-400">
                    Subtotal
                  </span>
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
                    <span className="text-gray-500 dark:text-gray-400">
                      VAT
                    </span>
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
                  <div className="mb-1 mt-1 border-t border-gray-200 pt-1 dark:border-gray-700">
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
                {orderType === 'DELIVERY' && deliveryChargeAmount > 0 ? (
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-gray-500 dark:text-gray-400">
                      Delivery Charge
                      {!includeDeliveryChargeInSale ? (
                        <span className="ml-1 font-medium text-warning-600 dark:text-warning-400">
                          (not in sale)
                        </span>
                      ) : null}
                    </span>
                    <span>{formatLkr(deliveryChargeAmount)}</span>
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
                  No register assigned. Select a terminal from the Cashier
                  Dashboard before placing{' '}
                  {orderType === 'TAKEAWAY' ? 'take-away' : 'delivery'} orders.
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-2">
                <Button
                  className="min-h-10"
                  variant="outline"
                  onClick={onSaveDraft}
                  disabled={
                    !isHydrated || orderItems.length === 0 || isSubmitting
                  }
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
                  disabled={
                    !isHydrated || orderItems.length === 0 || isSubmitting
                  }
                >
                  Print Bill
                </Button>
                <Button
                  className="min-h-10 border-error-500/40 bg-error-500/10 text-error-500"
                  variant="outline"
                  onClick={onClearOrder}
                  disabled={
                    !isHydrated || orderItems.length === 0 || isSubmitting
                  }
                >
                  Clear
                </Button>
                <Button
                  className="col-span-2 min-h-12 bg-brand-500 text-base text-white hover:bg-brand-600"
                  onClick={onOpenPaymentModal}
                  disabled={!canPay}
                >
                  Pay
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
