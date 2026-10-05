import { ChevronDownIcon, ChevronUpIcon } from '@/icons';
import { useState } from 'react';
import type { OrderType, WaiterOption } from '../state/pos.types';

type POSHeaderProps = {
  businessId: string;
  resolvedRegisterId: string;
  registerDisplayLabel: string;
  orderType: OrderType;
  selectedTableName: string;
  selectedWaiterId: string;
  waiters: WaiterOption[];
  waitersError: string;
  dineInOpenOrdersCount: number;
  takeawayDeliveryOpenOrdersCount: number;
  orderTypeLabel: Record<OrderType, string>;
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  onOrderTypeChange: (value: OrderType) => void;
  onOpenTableModal: () => void;
  onWaiterChange: (value: string) => void;
  onOpenCustomerModal: () => void;
  onOpenOrdersModal: () => void;
};

const controlClass =
  'h-7 min-w-0 w-full rounded-md border px-2 text-xs leading-none max-xl:h-11 max-xl:text-sm max-sm:px-1.5';

const countBadgeClass =
  'inline-flex min-w-4 shrink-0 items-center justify-center rounded-full bg-brand-primary px-1 py-px text-[9px] font-semibold leading-none text-content-on-brand max-xl:min-w-5 max-xl:py-0.5 max-xl:text-[10px]';

export default function POSHeader(props: POSHeaderProps) {
  const {
    businessId,
    resolvedRegisterId,
    registerDisplayLabel,
    orderType,
    selectedTableName,
    selectedWaiterId,
    waiters,
    waitersError,
    dineInOpenOrdersCount,
    takeawayDeliveryOpenOrdersCount,
    orderTypeLabel,
    isSidebarOpen,
    onToggleSidebar,
    onOrderTypeChange,
    onOpenTableModal,
    onWaiterChange,
    onOpenCustomerModal,
    onOpenOrdersModal,
  } = props;
  const isDineIn = orderType === 'DINEIN';
  const [controlsOpen, setControlsOpen] = useState(false);
  const totalOpenOrders =
    dineInOpenOrdersCount + takeawayDeliveryOpenOrdersCount;
  const statusLabel = isDineIn
    ? `${orderTypeLabel[orderType]} · ${selectedTableName || 'No table'}`
    : orderTypeLabel[orderType];

  return (
    <div className="flex flex-row items-center justify-between gap-2 rounded-md border border-border-default bg-surface-base px-2 py-1 max-lg:flex-col max-lg:items-stretch max-lg:gap-1.5 max-lg:px-1.5 max-lg:py-1.5 pos-tablet-l:py-1.5">
      <div className="flex min-w-0 items-center gap-1.5 max-lg:w-full">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={isSidebarOpen ? 'Close sidebar' : 'Open sidebar'}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border-default text-content-tertiary transition hover:border-brand-primary hover:bg-brand-primary-soft hover:text-brand-primary max-xl:h-11 max-xl:w-11"
        >
          {isSidebarOpen ? (
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden
            >
              <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M6.21967 7.28131C5.92678 6.98841 5.92678 6.51354 6.21967 6.22065C6.51256 5.92775 6.98744 5.92775 7.28033 6.22065L11.999 10.9393L16.7176 6.22078C17.0105 5.92789 17.4854 5.92788 17.7782 6.22078C18.0711 6.51367 18.0711 6.98855 17.7782 7.28144L13.0597 12L17.7782 16.7186C18.0711 17.0115 18.0711 17.4863 17.7782 17.7792C17.4854 18.0721 17.0105 18.0721 16.7176 17.7792L11.999 13.0607L7.28033 17.7794C6.98744 18.0722 6.51256 18.0722 6.21967 17.7794C5.92678 17.4865 5.92678 17.0116 6.21967 16.7187L10.9384 12L6.21967 7.28131Z"
                fill="currentColor"
              />
            </svg>
          ) : (
            <svg
              width="13"
              height="10"
              viewBox="0 0 16 12"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden
            >
              <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M0.583252 1C0.583252 0.585788 0.919038 0.25 1.33325 0.25H14.6666C15.0808 0.25 15.4166 0.585786 15.4166 1C15.4166 1.41421 15.0808 1.75 14.6666 1.75L1.33325 1.75C0.919038 1.75 0.583252 1.41422 0.583252 1ZM0.583252 11C0.583252 10.5858 0.919038 10.25 1.33325 10.25L14.6666 10.25C15.0808 10.25 15.4166 10.5858 15.4166 11C15.4166 11.4142 15.0808 11.75 14.6666 11.75L1.33325 11.75C0.919038 11.75 0.583252 11.4142 0.583252 11ZM1.33325 5.25C0.919038 5.25 0.583252 5.58579 0.583252 6C0.583252 6.41421 0.919038 6.75 1.33325 6.75L7.99992 6.75C8.41413 6.75 8.74992 6.41421 8.74992 6C8.74992 5.58579 8.41413 5.25 7.99992 5.25L1.33325 5.25Z"
                fill="currentColor"
              />
            </svg>
          )}
        </button>
        <div className="flex min-w-0 items-baseline gap-1.5 truncate leading-none max-lg:flex-1 max-lg:flex-col max-lg:gap-1">
          <p className="truncate text-xs font-semibold tracking-wide text-content-primary max-lg:max-w-full max-lg:text-sm">
            {businessId}
          </p>
          {resolvedRegisterId ? (
            <p className="truncate text-[10px] font-medium text-feedback-positive max-lg:max-w-full max-lg:text-[11px]">
              · {registerDisplayLabel}
            </p>
          ) : (
            <p className="truncate text-[10px] font-medium text-feedback-caution max-lg:max-w-full max-lg:text-[11px]">
              · No register
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setControlsOpen((open) => !open)}
          aria-expanded={controlsOpen}
          aria-controls="pos-header-controls"
          className="hidden min-h-11 max-w-[55%] shrink-0 items-center gap-1.5 rounded-md border border-border-default bg-surface-subtle px-3 text-sm font-medium text-content-primary transition hover:border-border-strong max-lg:inline-flex"
        >
          <span className="truncate">{statusLabel}</span>
          {totalOpenOrders > 0 ? (
            <span className={countBadgeClass}>{totalOpenOrders}</span>
          ) : null}
          {controlsOpen ? (
            <ChevronUpIcon className="h-4 w-4 shrink-0" />
          ) : (
            <ChevronDownIcon className="h-4 w-4 shrink-0" />
          )}
        </button>
      </div>

      {/* Below lg: collapsible 3×2 grid · lg+: type/table/waiter + action buttons inline */}
      <div
        id="pos-header-controls"
        className={`flex w-auto flex-row items-center gap-1 max-lg:w-full max-lg:flex-col max-lg:items-stretch ${
          controlsOpen ? '' : 'max-lg:hidden'
        }`}
      >
        <div className="grid w-[560px] grid-cols-3 gap-1 max-lg:w-full pos-tablet-l:w-[380px]">
          <select
            value={orderType}
            onChange={(e) => onOrderTypeChange(e.target.value as OrderType)}
            aria-label="Sales type"
            className={`${controlClass} border-border-default bg-surface-base text-content-primary`}
          >
            {Object.entries(orderTypeLabel).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onOpenTableModal}
            disabled={!isDineIn}
            aria-label="Select table"
            className={`${controlClass} truncate text-left ${
              isDineIn
                ? 'border-border-default bg-surface-base text-content-primary'
                : 'cursor-not-allowed border-border-subtle bg-surface-subtle text-content-muted'
            }`}
          >
            {selectedTableName || 'Table'}
          </button>
          <select
            value={selectedWaiterId}
            onChange={(e) => onWaiterChange(e.target.value)}
            disabled={!isDineIn}
            aria-label="Select waiter"
            className={`${controlClass} ${
              isDineIn
                ? 'border-border-default bg-surface-base text-content-primary'
                : 'cursor-not-allowed border-border-subtle bg-surface-subtle text-content-muted'
            }`}
          >
            <option value="">Waiter</option>
            {waiters.map((waiter) => (
              <option key={waiter.id} value={waiter.id}>
                {waiter.name}
              </option>
            ))}
          </select>
        </div>
        {waitersError ? (
          <p className="text-[10px] leading-none text-feedback-negative">
            {waitersError}
          </p>
        ) : null}
        <div className="flex w-auto items-center gap-1 max-lg:grid max-lg:w-full max-lg:grid-cols-3">
          <button
            type="button"
            onClick={onOpenTableModal}
            disabled={!isDineIn}
            className={`${controlClass} relative inline-flex items-center justify-center gap-1 lg:w-auto pos-tablet-l:px-3 ${
              isDineIn
                ? 'border-border-default bg-surface-base text-content-secondary'
                : 'cursor-not-allowed border-border-subtle bg-surface-subtle text-content-muted'
            }`}
          >
            <span className="truncate">Tables</span>
            {dineInOpenOrdersCount > 0 ? (
              <span className={countBadgeClass}>{dineInOpenOrdersCount}</span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={onOpenCustomerModal}
            className={`${controlClass} inline-flex items-center justify-center border-border-default bg-surface-base text-content-secondary lg:w-auto pos-tablet-l:px-3`}
          >
            <span className="truncate">Customers</span>
          </button>
          <button
            type="button"
            onClick={onOpenOrdersModal}
            className={`${controlClass} relative inline-flex items-center justify-center gap-1 border-border-default bg-surface-base text-content-secondary lg:w-auto pos-tablet-l:px-3`}
          >
            <span className="truncate">Orders</span>
            {takeawayDeliveryOpenOrdersCount > 0 ? (
              <span className={countBadgeClass}>
                {takeawayDeliveryOpenOrdersCount}
              </span>
            ) : null}
          </button>
        </div>
      </div>
    </div>
  );
}
