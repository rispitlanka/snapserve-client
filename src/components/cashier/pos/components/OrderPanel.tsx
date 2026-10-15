'use client';

import { formatLkr } from '@/lib/format';
import Button from '@/components/ui/button/Button';
import IconActionButton from '@/components/ui/button/IconActionButton';
import SearchableSelect from '@/components/form/SearchableSelect';
import { ChevronDownIcon, ChevronUpIcon } from '@/icons';
import DeleteSweepRoundedIcon from '@mui/icons-material/DeleteSweepRounded';
import PercentRoundedIcon from '@mui/icons-material/PercentRounded';
import PostAddRoundedIcon from '@mui/icons-material/PostAddRounded';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import SoupKitchenRoundedIcon from '@mui/icons-material/SoupKitchenRounded';
import { useCallback, useMemo, useState, type ComponentType } from 'react';
import { formatAddonSummary } from '../domain/item-configuration';
import SubmitOrderModal from './SubmitOrderModal';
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

const ACTION_BUTTON_CLASS = 'min-h-10';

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
      className="relative inline-flex shrink-0 items-center gap-1 rounded-full border border-border-default bg-surface-base px-2 py-0.5 text-[11px] font-medium text-content-secondary transition hover:border-border-strong hover:bg-surface-subtle max-lg:min-h-11 max-lg:rounded-lg max-lg:px-3 max-lg:text-xs"
    >
      {ordersButtonLabel}
      {openOrdersCount > 0 ? (
        <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-brand-primary px-1 py-0.5 text-[9px] font-semibold text-content-on-brand">
          {openOrdersCount}
        </span>
      ) : null}
    </button>
  );
}

type RailAction = {
  key: string;
  label: string;
  shortLabel: string;
  Icon: ComponentType<{ className?: string }>;
  onClick: () => void;
  disabled: boolean;
  danger?: boolean;
};

/**
 * Vertical icon strip beside the item list that replaces the button grid
 * below 1367px. Below `lg` (touch, no hover) each icon carries a short label
 * instead of a tooltip, and the strip scrolls when the panel is short.
 */
function OrderActionRail({ actions }: { actions: RailAction[] }) {
  return (
    <nav
      aria-label="Order actions"
      className="hidden w-11 shrink-0 flex-col gap-1.5 pos-compact:flex max-lg:flex max-lg:min-h-0 max-lg:w-12 max-lg:overflow-y-auto max-lg:overscroll-contain"
    >
      {actions.map(
        ({ key, label, shortLabel, Icon, onClick, disabled, danger }) => (
          <button
            key={key}
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-label={label}
            title={label}
            className={`group relative flex h-11 w-11 shrink-0 touch-manipulation flex-col items-center justify-center gap-0.5 rounded-lg border transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 max-lg:h-12 max-lg:w-12 ${
              danger
                ? 'mt-auto border-feedback-negative/40 bg-feedback-negative-surface text-feedback-negative hover:opacity-90'
                : 'border-border-default bg-surface-subtle text-content-secondary hover:border-border-strong hover:bg-surface-raised hover:text-content-primary'
            }`}
          >
            <Icon className="size-5" />
            <span className="hidden max-w-full truncate px-0.5 text-[9px] font-medium leading-none max-lg:block">
              {shortLabel}
            </span>
            <span className="pointer-events-none absolute right-full top-1/2 z-10 mr-2 -translate-y-1/2 whitespace-nowrap rounded-md bg-gray-900 px-2 py-1 text-xs font-medium text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 max-lg:hidden dark:bg-gray-700">
              {label}
            </span>
          </button>
        ),
      )}
    </nav>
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
    'flex h-5 w-5 shrink-0 items-center justify-center text-xs font-semibold text-content-secondary transition hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-40 max-lg:h-7 max-lg:w-7 max-lg:touch-manipulation max-lg:text-sm max-lg:active:bg-surface-raised pos-compact:h-6 pos-compact:w-6 pos-compact:touch-manipulation pos-compact:text-xs pos-compact:active:bg-surface-raised';

  return (
    <div
      className="inline-flex w-fit shrink-0 items-center overflow-hidden rounded border border-border-default bg-surface-base max-lg:rounded-lg pos-compact:rounded-md"
      aria-label="Quantity"
    >
      <button
        type="button"
        aria-label="Decrease quantity"
        disabled={disabled || quantity <= 1}
        onClick={() => onUpdateQty(lineId, -1)}
        className={`${buttonClass} border-r border-border-default`}
      >
        −
      </button>
      <span className="min-w-5 px-1 text-center text-[11px] font-bold tabular-nums leading-5 text-content-primary max-lg:min-w-6 max-lg:text-xs max-lg:leading-7 pos-compact:min-w-6 pos-compact:text-xs pos-compact:leading-6">
        {quantity}
      </span>
      <button
        type="button"
        aria-label="Increase quantity"
        disabled={disabled}
        onClick={() => onUpdateQty(lineId, 1)}
        className={`${buttonClass} border-l border-border-default`}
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
    <article className="rounded-lg border border-border-default bg-surface-raised px-2 py-1.5 transition hover:border-border-strong hover:bg-surface-subtle max-lg:rounded-none max-lg:border-x-0 max-lg:border-t-0 max-lg:border-border-subtle max-lg:bg-transparent max-lg:px-1 max-lg:py-2 pos-compact:rounded-none pos-compact:border-x-0 pos-compact:border-t-0 pos-compact:border-border-subtle pos-compact:bg-transparent pos-compact:px-1 pos-compact:py-2">
      {/* Below lg, a list narrower than 22rem moves price and controls onto a second row. */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-1.5 max-lg:gap-2 max-lg:@max-[22rem]:grid-cols-[minmax(0,1fr)_auto_auto] max-lg:@max-[22rem]:gap-y-1.5 pos-compact:gap-2">
        <button
          type="button"
          onClick={() => onItemEditClick(item)}
          disabled={isSubmitting}
          className="min-w-0 text-left max-lg:@max-[22rem]:col-span-3"
        >
          <p className="truncate text-sm font-medium text-content-primary">
            {item.name}
          </p>
          {metaParts.length > 0 ? (
            <p className="mt-0.5 truncate text-[11px] text-content-tertiary max-lg:text-xs pos-compact:text-xs">
              {metaParts.join(' · ')}
            </p>
          ) : null}
          {item.notes?.trim() ? (
            <p className="mt-0.5 truncate text-[11px] italic text-content-muted">
              {item.notes}
            </p>
          ) : null}
          {lineDiscount > 0 ? (
            <p className="mt-0.5 text-[10px] text-feedback-negative">
              Discount −{formatLkr(lineDiscount)}
              {item.itemDiscountType === 'AMOUNT' &&
              (item.itemDiscountQuantity ?? 1) > 1
                ? ` (${item.itemDiscountQuantity} × ${formatLkr(item.itemDiscountAmount ?? 0)})`
                : ''}
            </p>
          ) : null}
        </button>

        <p className="text-sm font-semibold tabular-nums text-content-primary max-lg:order-2 max-lg:min-w-18 max-lg:text-right pos-compact:order-2 pos-compact:min-w-18 pos-compact:text-right">
          {formatLkr(lineNet)}
        </p>

        <div className="max-lg:order-1 pos-compact:order-1">
          <OrderLineQtyStepper
            quantity={item.quantity}
            lineId={item.lineId}
            disabled={isSubmitting}
            onUpdateQty={onUpdateQty}
          />
        </div>

        <IconActionButton
          action="delete"
          label="Remove item"
          disabled={isSubmitting}
          onClick={() => onUpdateQty(item.lineId, -999)}
          className="!h-7 !w-7 shrink-0 max-lg:order-3 pos-compact:order-3 pos-compact:!h-6 pos-compact:!w-6"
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
      className="flex h-9 w-full shrink-0 items-center justify-between gap-2 rounded-lg border border-border-default bg-surface-subtle px-3 text-left transition hover:border-border-strong hover:bg-surface-raised max-lg:h-11"
    >
      <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-content-secondary">
        {open ? (
          <ChevronDownIcon className="h-4 w-4" />
        ) : (
          <ChevronUpIcon className="h-4 w-4" />
        )}
        {open ? 'Close totals' : 'Open totals'}
      </span>
      <span className="text-sm font-bold tabular-nums text-content-primary">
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
  onSaveDraft: (description?: string) => void;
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

  const [isSubmitPromptOpen, setIsSubmitPromptOpen] = useState(false);
  const openSubmitPrompt = () => setIsSubmitPromptOpen(true);

  const hasNoItems = orderItems.length === 0;
  const isOrderActionBlocked = !isHydrated || hasNoItems || isSubmitting;
  const railActions: RailAction[] = [
    {
      key: 'discount',
      label: 'Discount',
      shortLabel: 'Discount',
      Icon: PercentRoundedIcon,
      onClick: onOpenDiscountModal,
      disabled: hasNoItems,
    },
    {
      key: 'extra-charge',
      label: 'Extra charge',
      shortLabel: 'Extra',
      Icon: PostAddRoundedIcon,
      onClick: onOpenExtraChargeModal,
      disabled: hasNoItems,
    },
    {
      key: 'submit',
      label: 'Submit order',
      shortLabel: 'Submit',
      Icon: SendRoundedIcon,
      onClick: openSubmitPrompt,
      disabled: isOrderActionBlocked,
    },
    {
      key: 'kot',
      label: 'Print KOT',
      shortLabel: 'KOT',
      Icon: SoupKitchenRoundedIcon,
      onClick: onPrintKOT,
      disabled: isOrderActionBlocked || !canPrintKOT,
    },
    {
      key: 'bill',
      label: 'Print bill',
      shortLabel: 'Bill',
      Icon: PrintRoundedIcon,
      onClick: onPrintBill,
      disabled: isOrderActionBlocked,
    },
    {
      key: 'clear',
      label: 'Clear order',
      shortLabel: 'Clear',
      Icon: DeleteSweepRoundedIcon,
      onClick: onClearOrder,
      disabled: isOrderActionBlocked,
      danger: true,
    },
  ];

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
    <section className="flex h-full max-h-screen min-h-0 flex-col overflow-hidden rounded-xl border border-border-default bg-surface-base p-3 max-lg:overflow-y-auto max-lg:overscroll-contain pos-compact:p-2.5 pos-mobile-l:p-2 pos-phone:rounded-none pos-phone:border-0">
      {/* Below lg the whole panel scrolls once the item list hits its minimum height */}
      <div className="flex min-h-0 flex-1 flex-col max-lg:min-h-36">
        <div className="shrink-0">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 pos-compact:flex-nowrap">
            <div className="flex min-w-0 items-center gap-2 pos-compact:gap-1.5">
              <h2 className="truncate text-sm font-semibold text-content-primary xl:text-base">
                Current Order {activeOrder ? `- ${activeOrder.label}` : ''}
              </h2>
              <span className="shrink-0 rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-content-secondary xl:px-2.5 xl:py-1 xl:text-xs">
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
                className="min-w-0 flex-1 rounded-lg border border-border-default bg-surface-subtle px-3 py-2 text-left text-xs text-content-secondary transition hover:border-border-strong hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-60 max-lg:min-h-11 pos-compact:px-2.5 pos-compact:py-1.5"
              >
                {hasCustomerDetails ? (
                  <>
                    <p>
                      Customer:{' '}
                      <span className="font-semibold text-content-primary">
                        {displayCustomerName || '—'}
                      </span>
                    </p>
                    {displayCustomerMobile ? (
                      <p className="mt-0.5 text-content-tertiary">
                        Tel: {displayCustomerMobile}
                      </p>
                    ) : null}
                    {orderType === 'DELIVERY' && displayCustomerAddress ? (
                      <p className="mt-0.5 text-content-tertiary">
                        Zone: {displayCustomerAddress}
                      </p>
                    ) : orderType !== 'DELIVERY' && displayCustomerAddress ? (
                      <p className="mt-0.5 text-content-tertiary">
                        Address: {displayCustomerAddress}
                      </p>
                    ) : null}
                    <p className="mt-1 text-[10px] font-medium text-content-muted pos-compact:hidden">
                      Tap to change customer
                    </p>
                  </>
                ) : (
                  <p className="font-medium text-content-primary">
                    {orderType === 'DELIVERY'
                      ? 'Add delivery customer'
                      : 'Add take-away customer'}
                    <span className="mt-0.5 block text-[10px] font-normal text-content-muted">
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
                  className="inline-flex shrink-0 items-center justify-center rounded-lg border border-feedback-negative/40 bg-feedback-negative-surface px-2.5 text-[11px] font-semibold text-feedback-negative transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 max-lg:min-h-11 max-lg:min-w-11"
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

        <div className="flex min-h-0 flex-1 gap-2">
          <div className="@container min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain pr-1 max-lg:space-y-0 pos-compact:space-y-0">
            {orderItems.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border-strong p-5 text-center text-sm text-content-muted">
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
          <OrderActionRail actions={railActions} />
        </div>
      </div>

      <div className="mt-2 shrink-0 space-y-2 border-t border-border-subtle pt-2">
        <div className="max-lg:hidden pos-compact:hidden">
          <TotalsToggleBar
            open={totalsOpen}
            total={total}
            onToggle={toggleTotals}
          />
        </div>

        <div
          id="pos-order-totals-panel"
          className={`grid transition-[grid-template-rows] duration-200 ease-out max-lg:hidden pos-compact:hidden ${
            totalsOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
          }`}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="space-y-2 pt-0.5">
              <div className="rounded-lg border border-border-default bg-surface-subtle p-3 text-sm text-content-primary">
                <div className="mb-1 flex justify-between">
                  <span className="text-content-tertiary">Subtotal</span>
                  <span>{formatLkr(subtotal)}</span>
                </div>
                {discountAmount > 0 ? (
                  <div className="mb-1 flex justify-between text-feedback-negative">
                    <span>{discountLabel}</span>
                    <span>-{formatLkr(discountAmount)}</span>
                  </div>
                ) : null}
                {discountReason ? (
                  <p className="mb-1 text-xs text-content-tertiary">
                    Reason: {discountReason}
                  </p>
                ) : null}
                {vatAmount > 0 ? (
                  <div className="mb-1 flex justify-between">
                    <span className="text-content-tertiary">VAT</span>
                    <span>{formatLkr(vatAmount)}</span>
                  </div>
                ) : null}
                {serviceChargeAmount > 0 ? (
                  <div className="mb-1 flex justify-between">
                    <span className="text-content-tertiary">
                      Service Charge
                    </span>
                    <span>{formatLkr(serviceChargeAmount)}</span>
                  </div>
                ) : null}
                {extraCharges.length > 0 ? (
                  <div className="mb-1 mt-1 border-t border-border-default pt-1">
                    <span className="text-xs font-semibold text-content-tertiary">
                      Extra Charges
                    </span>
                    {extraCharges.map((ec, idx) => (
                      <div
                        key={idx}
                        className="flex justify-between pl-2 text-xs text-content-secondary"
                      >
                        <span>{ec.reason}</span>
                        <span>{formatLkr(ec.amount)}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
                {orderType === 'DELIVERY' && deliveryChargeAmount > 0 ? (
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-content-tertiary">
                      Delivery Charge
                      {!includeDeliveryChargeInSale ? (
                        <span className="ml-1 font-medium text-feedback-caution">
                          (not in sale)
                        </span>
                      ) : null}
                    </span>
                    <span>{formatLkr(deliveryChargeAmount)}</span>
                  </div>
                ) : null}
                <div className="mt-2 flex justify-between border-t border-border-default pt-2 text-lg font-bold">
                  <span>Total</span>
                  <span className="text-content-primary">
                    {formatLkr(total)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-10 border-border-default bg-surface-base text-content-secondary max-lg:min-h-11 max-lg:py-2"
                  onClick={onOpenDiscountModal}
                  disabled={orderItems.length === 0}
                >
                  Discount
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-10 border-border-default bg-surface-base text-content-secondary max-lg:min-h-11 max-lg:py-2"
                  onClick={onOpenExtraChargeModal}
                  disabled={orderItems.length === 0}
                >
                  Extra Charge
                </Button>
              </div>
            </div>
          </div>
        </div>

        {!resolvedRegisterId && orderType !== 'DINEIN' ? (
          <div className="rounded-lg border border-feedback-caution/40 bg-feedback-caution-surface px-3 py-2 text-xs text-feedback-caution">
            No register assigned. Select a terminal from the Cashier Dashboard
            before placing {orderType === 'TAKEAWAY' ? 'take-away' : 'delivery'}{' '}
            orders.
          </div>
        ) : null}

        <div className="hidden px-1 max-lg:block pos-compact:block">
          <div className="flex justify-between text-sm text-gray-500 dark:text-gray-400">
            <span>Subtotal</span>
            <span className="tabular-nums">{formatLkr(subtotal)}</span>
          </div>
          <div className="mt-0.5 flex justify-between text-base font-bold text-gray-900 dark:text-white">
            <span>Total</span>
            <span className="tabular-nums">{formatLkr(total)}</span>
          </div>
        </div>

        {/* Always visible — not inside collapsible totals */}
        <div className="grid grid-cols-2 gap-2 max-lg:hidden pos-compact:hidden">
          <Button
            className={ACTION_BUTTON_CLASS}
            variant="outline"
            onClick={openSubmitPrompt}
            disabled={!isHydrated || orderItems.length === 0 || isSubmitting}
          >
            Submit
          </Button>
          <Button
            className={ACTION_BUTTON_CLASS}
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
            className={ACTION_BUTTON_CLASS}
            variant="outline"
            onClick={onPrintBill}
            disabled={!isHydrated || orderItems.length === 0 || isSubmitting}
          >
            Print Bill
          </Button>
          <Button
            className={`${ACTION_BUTTON_CLASS} border-feedback-negative/40 bg-feedback-negative-surface text-feedback-negative`}
            variant="outline"
            onClick={onClearOrder}
            disabled={!isHydrated || orderItems.length === 0 || isSubmitting}
          >
            Clear
          </Button>
        </div>

        <Button
          className="min-h-12 w-full bg-brand-primary text-base text-content-on-brand hover:bg-brand-primary-hover pos-compact:h-11 pos-compact:min-h-11 pos-compact:py-0"
          onClick={onOpenPaymentModal}
          disabled={!canPay}
        >
          Pay · {formatLkr(total)}
        </Button>
      </div>

      {isSubmitPromptOpen ? (
        <SubmitOrderModal
          initialDescription={activeOrder?.description ?? ''}
          onClose={() => setIsSubmitPromptOpen(false)}
          onSubmit={(description) => {
            setIsSubmitPromptOpen(false);
            onSaveDraft(description);
          }}
        />
      ) : null}
    </section>
  );
}
