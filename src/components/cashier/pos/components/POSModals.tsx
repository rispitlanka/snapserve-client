import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { DeliveryIcon, PendingIcon, PurchasesIcon } from '@/icons';
import { formatLkr, formatSaleTypeLabel } from '@/lib/format';
import PhoneRoundedIcon from '@mui/icons-material/PhoneRounded';
import type { SvgIconComponent } from '@mui/icons-material';
import { useState } from 'react';
import type {
  ActiveDraftOrder,
  DefaultBillPrintType,
  DiscountType,
  OrderType,
  PosTable,
  SplitPaymentLine,
  TableStatus,
} from '../state/pos.types';
import type { CustomerChoice, MenuItem, OrderItem } from '../types';
import OrderDiscountModal from './OrderDiscountModal';
import PaymentModal from './PaymentModal';
import UnifiedItemConfigurationModal from './UnifiedItemConfigurationModal';
import ExtraChargeModal from './ExtraChargeModal';
import POSBillSendModal from './POSBillSendModal';
import { resolveDraftTableId } from '../domain/resolve-pos-table';

function getDraftCustomerDisplay(draft: ActiveDraftOrder) {
  const name =
    draft.selectedCustomer?.name?.trim() || draft.deliveryCustomerName.trim();
  const phone =
    draft.selectedCustomer?.mobileNumber?.trim() ||
    draft.deliveryCustomerMobile.trim();
  return { name, phone };
}

type CustomerModalBodyProps = {
  orderType: OrderType;
  customersError: string | null;
  isCustomersLoading: boolean;
  isCreatingCustomer: boolean;
  filteredCustomers: CustomerChoice[];
  customerSearch: string;
  draftCustomerName: string;
  draftCustomerMobile: string;
  draftCustomerAddress: string;
  onCustomerSearchChange: (value: string) => void;
  onSelectCustomer: (customer: CustomerChoice) => void;
  onClearCustomer?: () => void;
  onCreateCustomer: (name: string, mobileNumber: string) => void;
};

/** Remount via `key` when the modal opens so draft fields initialize without an effect. */
function CustomerModalBody({
  customersError,
  isCustomersLoading,
  isCreatingCustomer,
  filteredCustomers,
  customerSearch,
  draftCustomerName,
  draftCustomerMobile,
  onCustomerSearchChange,
  onSelectCustomer,
  onClearCustomer,
  onCreateCustomer,
}: CustomerModalBodyProps) {
  const [newCustomerName, setNewCustomerName] = useState(draftCustomerName);
  const [newCustomerMobile, setNewCustomerMobile] =
    useState(draftCustomerMobile);

  const hasDraftCustomer =
    Boolean(draftCustomerName.trim()) || Boolean(draftCustomerMobile.trim());

  return (
    <>
      <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">
        Customers
      </h3>
      {customersError ? (
        <div className="mt-3 rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-xs text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          {customersError}
        </div>
      ) : null}
      {hasDraftCustomer ? (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 dark:border-brand-500/30 dark:bg-brand-500/10">
          <div className="min-w-0 text-xs text-brand-700 dark:text-brand-300">
            <p className="truncate font-semibold">
              Selected: {draftCustomerName.trim() || '—'}
            </p>
            {draftCustomerMobile.trim() ? (
              <p className="truncate text-[11px] opacity-80">
                {draftCustomerMobile.trim()}
              </p>
            ) : null}
          </div>
          {onClearCustomer ? (
            <Button
              size="sm"
              type="button"
              variant="outline"
              onClick={onClearCustomer}
              className="h-8 shrink-0 border-error-300 bg-white text-xs text-error-600 hover:bg-error-50 dark:border-error-500/40 dark:bg-transparent dark:text-error-400 dark:hover:bg-error-500/10"
            >
              Remove
            </Button>
          ) : null}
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
          onClick={() => {
            const customer = filteredCustomers[0];
            if (!customer) return;
            onSelectCustomer(customer);
          }}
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
          placeholder="Customer name"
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
            onCreateCustomer(newCustomerName, newCustomerMobile);
          }}
          disabled={isCreatingCustomer}
          className="h-10 w-full"
        >
          {isCreatingCustomer
            ? 'Saving...'
            : hasDraftCustomer
              ? 'Update customer details'
              : 'Add customer'}
        </Button>
      </div>
      <div className="mt-4 max-h-[420px] overflow-y-auto">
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
        {!isCustomersLoading && filteredCustomers.length > 0 ? (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
            {filteredCustomers.map((customer) => (
              <button
                key={customer.id}
                type="button"
                className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-left hover:border-brand-300 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-brand-500/40"
                onClick={() => onSelectCustomer(customer)}
              >
                <p className="truncate text-sm font-medium text-gray-800 dark:text-gray-100">
                  {customer.name}
                </p>
                <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                  {customer.mobileNumber || 'No mobile'}
                </p>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </>
  );
}

function getDraftOrderTypeLabel(draft: ActiveDraftOrder): string {
  if (draft.orderType === 'DINEIN' && !draft.selectedTable) {
    return 'Dine-In (no table)';
  }
  return formatSaleTypeLabel(draft.orderType);
}

function getDraftOrderTypeMeta(draft: ActiveDraftOrder): {
  label: string;
  Icon: SvgIconComponent;
  iconClassName: string;
} {
  if (draft.orderType === 'DINEIN' && !draft.selectedTable) {
    return {
      label: getDraftOrderTypeLabel(draft),
      Icon: PendingIcon,
      iconClassName: 'text-feedback-caution',
    };
  }
  if (draft.orderType === 'DELIVERY') {
    return {
      label: 'Delivery',
      Icon: DeliveryIcon,
      iconClassName: 'text-feedback-informative',
    };
  }
  if (draft.orderType === 'TAKEAWAY') {
    return {
      label: 'Take-Away',
      Icon: PurchasesIcon,
      iconClassName: 'text-feedback-caution',
    };
  }
  return {
    label: getDraftOrderTypeLabel(draft),
    Icon: PurchasesIcon,
    iconClassName: 'text-content-secondary',
  };
}

type ActiveOrderDraftListProps = {
  orders: ActiveDraftOrder[];
  activeOrderId: string;
  emptyLabel: string;
  onSelect: (draftId: string) => void;
  variant?: 'default' | 'compact';
};

function ActiveOrderDraftList({
  orders,
  activeOrderId,
  emptyLabel,
  onSelect,
  variant = 'default',
}: ActiveOrderDraftListProps) {
  if (orders.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border-strong p-4 text-center text-sm text-content-muted">
        {emptyLabel}
      </div>
    );
  }

  const cards = orders.map((draft) => {
    const { name: customerName, phone: customerPhone } =
      getDraftCustomerDisplay(draft);
    const invoiceLabel =
      draft.invoiceId?.trim() || draft.label.trim() || 'Order';
    const description = draft.description?.trim() ?? '';
    const titleLabel = description || invoiceLabel;
    const netAmount =
      typeof draft.netAmount === 'number' && draft.netAmount > 0
        ? draft.netAmount
        : null;
    const orderTypeMeta = getDraftOrderTypeMeta(draft);
    const OrderTypeIcon = orderTypeMeta.Icon;
    const itemCount = draft.orderItems.reduce(
      (sum, item) => sum + item.quantity,
      0,
    );
    const isActive = draft.id === activeOrderId;
    const cardClass = isActive
      ? 'border-border-focus bg-brand-primary-soft ring-1 ring-border-focus/40'
      : 'border-border-default bg-surface-raised hover:border-border-strong hover:bg-surface-subtle';

    if (variant === 'compact') {
      const deliveryZoneLabel =
        draft.deliveryZoneName.trim() || draft.deliveryAddress.trim();
      return (
        <button
          key={draft.id}
          type="button"
          onClick={() => onSelect(draft.id)}
          className={`w-full rounded-lg border px-3 py-2.5 text-left ${cardClass}`}
        >
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-base ${orderTypeMeta.iconClassName}`}
              title={orderTypeMeta.label}
            >
              <OrderTypeIcon fontSize="small" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p
                  className="truncate text-sm font-semibold text-content-primary"
                  title={titleLabel}
                >
                  {titleLabel}
                </p>
                <p className="shrink-0 text-sm font-semibold tabular-nums text-content-primary">
                  {netAmount != null ? formatLkr(netAmount) : '—'}
                </p>
              </div>
              {description ? (
                <p className="truncate text-[11px] text-content-muted">
                  {invoiceLabel}
                </p>
              ) : null}
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-content-tertiary">
                {customerName ? (
                  <span className="truncate font-medium text-content-secondary">
                    {customerName}
                  </span>
                ) : null}
                {customerPhone ? (
                  <span className="inline-flex items-center gap-0.5">
                    <PhoneRoundedIcon sx={{ fontSize: 12 }} />
                    {customerPhone}
                  </span>
                ) : null}
                {itemCount > 0 ? (
                  <span>
                    {itemCount} item{itemCount === 1 ? '' : 's'}
                  </span>
                ) : null}
              </div>
              {draft.orderType === 'DELIVERY' && deliveryZoneLabel ? (
                <p className="mt-1 truncate text-xs text-content-muted">
                  Zone: {deliveryZoneLabel}
                </p>
              ) : null}
            </div>
          </div>
        </button>
      );
    }

    return (
      <button
        key={draft.id}
        type="button"
        onClick={() => onSelect(draft.id)}
        className={`w-full rounded-lg border px-3 py-3 text-left ${cardClass}`}
      >
        <div className="flex items-start gap-3">
          <span
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-base ${orderTypeMeta.iconClassName}`}
          >
            <OrderTypeIcon fontSize="small" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p
                  className="truncate text-sm font-semibold text-content-primary"
                  title={titleLabel}
                >
                  {titleLabel}
                </p>
                <p className="mt-0.5 truncate text-xs text-content-tertiary">
                  {description
                    ? `${invoiceLabel} · ${orderTypeMeta.label}`
                    : orderTypeMeta.label}
                </p>
              </div>
              <p className="shrink-0 text-sm font-semibold tabular-nums text-content-primary">
                {netAmount != null ? formatLkr(netAmount) : '—'}
              </p>
            </div>
            {customerName || customerPhone ? (
              <div className="mt-2 text-sm text-content-secondary">
                {customerName ? (
                  <p className="truncate font-medium text-content-primary">
                    {customerName}
                  </p>
                ) : null}
                {customerPhone ? (
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-content-tertiary">
                    <PhoneRoundedIcon sx={{ fontSize: 14 }} />
                    <span className="truncate">{customerPhone}</span>
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="mt-2 text-xs italic text-content-muted">
                No customer assigned
              </p>
            )}
          </div>
        </div>
      </button>
    );
  });

  if (variant === 'compact') {
    return (
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
        {cards}
      </div>
    );
  }

  return <div className="space-y-2">{cards}</div>;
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
  dineInOrdersByTableId: Map<string, ActiveDraftOrder>;
  selectedTable: string;
  activeOrders: ActiveDraftOrder[];
  activeOrderId: string;
  deliveryOrders: ActiveDraftOrder[];
  takeawayOrders: ActiveDraftOrder[];
  unassignedDineInOrders: ActiveDraftOrder[];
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
  initialUnitPrice?: number;
  isSubmitting: boolean;
  isCreatingCustomer: boolean;
  orderType: OrderType;
  draftCustomerName: string;
  draftCustomerMobile: string;
  draftCustomerAddress: string;
  onCustomerSearchChange: (value: string) => void;
  onSelectCustomer: (customer: CustomerChoice) => void;
  onClearCustomer?: () => void;
  onCreateCustomer: (name: string, mobileNumber: string) => void;
  onCloseCustomerModal: () => void;
  onCloseTableModal: () => void;
  onSwitchDraftOrder: (draftId: string) => void;
  onSelectTable: (tableId: string) => void;
  onCloseOrdersModal: () => void;
  onCloseDiscountModal: () => void;
  onDiscountReasonChange: (value: string) => void;
  onApplyOrderDiscount: (
    type: DiscountType,
    value: number,
    reason: string,
  ) => void;
  onApplyItemDiscount: (
    lineIds: string[],
    type: DiscountType,
    value: number,
    reason: string,
    discountQuantity?: number,
  ) => void;
  onCloseItemOptionsModal: () => void;
  onSubmitItemConfigurations: (
    configs: import('../domain/item-configuration').ItemConfigurationSubmit[],
  ) => void;
  onClosePaymentModal: () => void;
  onPay: (payments: SplitPaymentLine[]) => void;
  showDeliveryChargeToggle?: boolean;
  deliveryChargeAmount?: number;
  includeDeliveryChargeInSale?: boolean;
  onIncludeDeliveryChargeInSaleChange?: (include: boolean) => void;
  isExtraChargeModalOpen: boolean;
  extraCharges: { reason: string; amount: number }[];
  onCloseExtraChargeModal: () => void;
  onApplyExtraCharges: (charges: { reason: string; amount: number }[]) => void;
  prePaymentBillModal?: {
    isOpen: boolean;
    orderId: string;
    customerName: string;
    customerMobile: string;
    billHtml: string;
  };
  defaultBillPrintType?: DefaultBillPrintType;
  onClosePrePaymentBillModal?: () => void;
  onSendSoftCopyPrePayment?: (orderId: string, phone: string) => Promise<void>;
  onPrintHardCopyPrePayment?: () => void;
  postPaymentBillModal?: {
    isOpen: boolean;
    orderId: string;
    customerName: string;
    customerMobile: string;
    billHtml: string;
  };
  onClosePostPaymentBillModal?: () => void;
  onSendSoftCopy?: (orderId: string, phone: string) => Promise<void>;
  onPrintHardCopyPostPayment?: () => void;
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
    dineInOrdersByTableId,
    selectedTable,
    activeOrders,
    activeOrderId,
    deliveryOrders,
    takeawayOrders,
    unassignedDineInOrders,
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
    initialUnitPrice,
    isSubmitting,
    isCreatingCustomer,
    orderType,
    draftCustomerName,
    draftCustomerMobile,
    draftCustomerAddress,
    onCustomerSearchChange,
    onSelectCustomer,
    onClearCustomer,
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
    showDeliveryChargeToggle = false,
    deliveryChargeAmount = 0,
    includeDeliveryChargeInSale = true,
    onIncludeDeliveryChargeInSaleChange,
    isExtraChargeModalOpen,
    extraCharges,
    onCloseExtraChargeModal,
    onApplyExtraCharges,
    prePaymentBillModal,
    defaultBillPrintType = 'HARDCOPY',
    onClosePrePaymentBillModal,
    onSendSoftCopyPrePayment,
    onPrintHardCopyPrePayment,
    postPaymentBillModal,
    onClosePostPaymentBillModal,
    onSendSoftCopy,
    onPrintHardCopyPostPayment,
  } = props;

  const handleSelectPendingOrder = (draftId: string) => {
    onSwitchDraftOrder(draftId);
    onCloseOrdersModal();
  };

  const openTakeawayDeliveryCount =
    takeawayOrders.length + deliveryOrders.length;

  const handleSelectUnassignedDineIn = (draftId: string) => {
    onSwitchDraftOrder(draftId);
  };

  const customerModalKey = [
    draftCustomerName,
    draftCustomerMobile,
    draftCustomerAddress,
    orderType,
  ].join('|');

  return (
    <>
      <Modal
        isOpen={isCustomerModalOpen}
        onClose={onCloseCustomerModal}
        className="mx-4 max-w-2xl p-5 dark:bg-gray-900"
      >
        {isCustomerModalOpen ? (
          <CustomerModalBody
            key={customerModalKey}
            orderType={orderType}
            customersError={customersError}
            isCustomersLoading={isCustomersLoading}
            isCreatingCustomer={isCreatingCustomer}
            filteredCustomers={filteredCustomers}
            customerSearch={customerSearch}
            draftCustomerName={draftCustomerName}
            draftCustomerMobile={draftCustomerMobile}
            draftCustomerAddress={draftCustomerAddress}
            onCustomerSearchChange={onCustomerSearchChange}
            onSelectCustomer={onSelectCustomer}
            onClearCustomer={onClearCustomer}
            onCreateCustomer={onCreateCustomer}
          />
        ) : null}
      </Modal>

      <Modal
        isOpen={isTableModalOpen}
        onClose={onCloseTableModal}
        className="mx-4 max-w-2xl p-5 dark:bg-gray-900"
      >
        <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">
          Restaurant Tables
        </h3>
        {unassignedDineInOrders.length > 0 ? (
          <div className="mt-3">
            <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Dine-In Orders (no table assigned)
            </p>
            <div className="mt-2 max-h-[220px] space-y-2 overflow-y-auto">
              <ActiveOrderDraftList
                orders={unassignedDineInOrders}
                activeOrderId={activeOrderId}
                emptyLabel="No unassigned dine-in orders."
                onSelect={handleSelectUnassignedDineIn}
              />
            </div>
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
              Select an order, then pick a table below to assign it.
            </p>
          </div>
        ) : null}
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
            const tableOrder = dineInOrdersByTableId.get(table.id);
            const computedStatus: TableStatus =
              table.status === 'INACTIVE'
                ? 'INACTIVE'
                : tableOrder || occupiedDineInTableIds.has(table.id)
                  ? 'OCCUPIED'
                  : 'AVAILABLE';
            const tableOrderLabel =
              tableOrder?.description?.trim() ||
              tableOrder?.invoiceId?.trim() ||
              tableOrder?.label.trim() ||
              '';
            const tableOrderAmount =
              tableOrder &&
              typeof tableOrder.netAmount === 'number' &&
              tableOrder.netAmount > 0
                ? tableOrder.netAmount
                : null;
            const { name: tableOrderCustomer } = tableOrder
              ? getDraftCustomerDisplay(tableOrder)
              : { name: '' };

            return (
              <button
                key={table.id}
                type="button"
                className={`rounded-xl border p-3 text-left ${tableStatusClass[computedStatus]} ${
                  selectedTable === table.id ? 'ring-2 ring-brand-400/70' : ''
                }`}
                disabled={computedStatus === 'INACTIVE'}
                onClick={() => {
                  const existingDraft =
                    tableOrder ??
                    activeOrders.find(
                      (order) =>
                        order.orderType === 'DINEIN' &&
                        resolveDraftTableId(order, tables) === table.id &&
                        (order.orderItems.length > 0 ||
                          Boolean(order.backendOrderId?.trim())),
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
                {tableOrder ? (
                  <div className="mt-2 border-t border-current/10 pt-2">
                    <p className="truncate text-xs font-medium">
                      {tableOrderLabel || 'Open order'}
                    </p>
                    {tableOrderCustomer ? (
                      <p className="mt-0.5 truncate text-[11px] opacity-80">
                        {tableOrderCustomer}
                      </p>
                    ) : null}
                    {tableOrderAmount != null ? (
                      <p className="mt-1 text-xs font-semibold text-content-primary">
                        {formatLkr(tableOrderAmount)}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </button>
            );
          })}
        </div>
      </Modal>

      <Modal
        isOpen={isOrdersModalOpen}
        onClose={onCloseOrdersModal}
        className="mx-4 max-w-3xl bg-surface-base p-5"
      >
        <h3 className="text-lg font-semibold text-content-primary">Orders</h3>
        <p className="mt-1 text-xs text-content-tertiary">
          Take-away and delivery orders for this register.
        </p>
        <div className="mt-4 max-h-[480px] space-y-4 overflow-y-auto">
          {openTakeawayDeliveryCount === 0 ? (
            <div className="rounded-lg border border-dashed border-border-strong p-4 text-center text-sm text-content-muted">
              No active take-away or delivery orders.
            </div>
          ) : null}
          {takeawayOrders.length > 0 ? (
            <section>
              <div className="mb-2 flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-feedback-caution-surface text-feedback-caution">
                  <PurchasesIcon fontSize="small" />
                </span>
                <h4 className="text-sm font-semibold text-content-primary">
                  Take-Away
                  <span className="ml-1.5 text-xs font-normal text-content-tertiary">
                    ({takeawayOrders.length})
                  </span>
                </h4>
              </div>
              <ActiveOrderDraftList
                orders={takeawayOrders}
                activeOrderId={activeOrderId}
                emptyLabel="No active take-away orders."
                onSelect={handleSelectPendingOrder}
                variant="compact"
              />
            </section>
          ) : null}
          {deliveryOrders.length > 0 ? (
            <section>
              <div className="mb-2 flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-feedback-informative-surface text-feedback-informative">
                  <DeliveryIcon fontSize="small" />
                </span>
                <h4 className="text-sm font-semibold text-content-primary">
                  Delivery
                  <span className="ml-1.5 text-xs font-normal text-content-tertiary">
                    ({deliveryOrders.length})
                  </span>
                </h4>
              </div>
              <ActiveOrderDraftList
                orders={deliveryOrders}
                activeOrderId={activeOrderId}
                emptyLabel="No active delivery orders."
                onSelect={handleSelectPendingOrder}
                variant="compact"
              />
            </section>
          ) : null}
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
          key={`${selectedMenuItem.id}-${editingItemLineId || 'new'}`}
          isOpen
          onClose={onCloseItemOptionsModal}
          selectedMenuItem={selectedMenuItem}
          selectedVariantId={selectedVariantId}
          editingItemLineId={editingItemLineId}
          editQuantity={editQuantity}
          initialAddonIds={initialAddonIds}
          initialNotes={initialNotes}
          initialUnitPrice={initialUnitPrice}
          onSubmitConfigurations={onSubmitItemConfigurations}
        />
      ) : null}

      <PaymentModal
        isOpen={isPaymentModalOpen}
        total={total}
        isSubmitting={isSubmitting}
        onClose={onClosePaymentModal}
        onPay={onPay}
        showDeliveryChargeToggle={showDeliveryChargeToggle}
        deliveryChargeAmount={deliveryChargeAmount}
        includeDeliveryChargeInSale={includeDeliveryChargeInSale}
        onIncludeDeliveryChargeInSaleChange={
          onIncludeDeliveryChargeInSaleChange
        }
      />

      {isExtraChargeModalOpen ? (
        <ExtraChargeModal
          key={`extra-charge-${activeOrderId}`}
          isOpen
          onClose={onCloseExtraChargeModal}
          extraCharges={extraCharges}
          onApplyExtraCharges={onApplyExtraCharges}
        />
      ) : null}

      {prePaymentBillModal?.isOpen ? (
        <POSBillSendModal
          isOpen={prePaymentBillModal.isOpen}
          orderId={prePaymentBillModal.orderId}
          customerName={prePaymentBillModal.customerName}
          customerMobile={prePaymentBillModal.customerMobile}
          defaultBillPrintType={defaultBillPrintType}
          onClose={onClosePrePaymentBillModal ?? (() => {})}
          onSendSoftCopy={onSendSoftCopyPrePayment ?? (async () => {})}
          onPrintHardCopy={onPrintHardCopyPrePayment ?? (() => {})}
        />
      ) : null}

      {postPaymentBillModal?.isOpen ? (
        <POSBillSendModal
          isOpen={postPaymentBillModal.isOpen}
          orderId={postPaymentBillModal.orderId}
          customerName={postPaymentBillModal.customerName}
          customerMobile={postPaymentBillModal.customerMobile}
          defaultBillPrintType={defaultBillPrintType}
          onClose={onClosePostPaymentBillModal ?? (() => {})}
          onSendSoftCopy={onSendSoftCopy ?? (async () => {})}
          onPrintHardCopy={onPrintHardCopyPostPayment ?? (() => {})}
        />
      ) : null}
    </>
  );
}
