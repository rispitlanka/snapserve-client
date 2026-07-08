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
  DiscountType,
  PosTable,
  SplitPaymentLine,
  TableStatus,
} from '../state/pos.types';
import type { CustomerChoice, MenuItem, OrderItem } from '../types';
import OrderDiscountModal from './OrderDiscountModal';
import PaymentModal from './PaymentModal';
import UnifiedItemConfigurationModal from './UnifiedItemConfigurationModal';
import ExtraChargeModal from './ExtraChargeModal';
import { resolveDraftTableId } from '../domain/resolve-pos-table';

function getDraftCustomerDisplay(draft: ActiveDraftOrder) {
  const name =
    draft.selectedCustomer?.name?.trim() || draft.deliveryCustomerName.trim();
  const phone =
    draft.selectedCustomer?.mobileNumber?.trim() ||
    draft.deliveryCustomerMobile.trim();
  return { name, phone };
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
      iconClassName: 'text-warning-600 dark:text-warning-400',
    };
  }
  if (draft.orderType === 'DELIVERY') {
    return {
      label: 'Delivery',
      Icon: DeliveryIcon,
      iconClassName: 'text-brand-600 dark:text-brand-400',
    };
  }
  if (draft.orderType === 'TAKEAWAY') {
    return {
      label: 'Take-Away',
      Icon: PurchasesIcon,
      iconClassName: 'text-warning-600 dark:text-warning-400',
    };
  }
  return {
    label: getDraftOrderTypeLabel(draft),
    Icon: PurchasesIcon,
    iconClassName: 'text-gray-600 dark:text-gray-300',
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
      <div className="rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500 dark:border-gray-700">
        {emptyLabel}
      </div>
    );
  }

  return (
    <>
      {orders.map((draft) => {
        const { name: customerName, phone: customerPhone } =
          getDraftCustomerDisplay(draft);
        const invoiceLabel =
          draft.invoiceId?.trim() || draft.label.trim() || 'Order';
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

        if (variant === 'compact') {
          const deliveryAddress = draft.deliveryAddress.trim();
          return (
            <button
              key={draft.id}
              type="button"
              onClick={() => onSelect(draft.id)}
              className={`w-full rounded-lg border px-3 py-2.5 text-left ${
                draft.id === activeOrderId
                  ? 'border-brand-400 bg-brand-50 dark:border-brand-500 dark:bg-brand-500/15'
                  : 'border-gray-200 bg-gray-50 hover:border-brand-300 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-brand-500/40'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white dark:bg-gray-900 ${orderTypeMeta.iconClassName}`}
                  title={orderTypeMeta.label}
                >
                  <OrderTypeIcon fontSize="small" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-gray-800 dark:text-gray-100">
                      {invoiceLabel}
                    </p>
                    <p className="shrink-0 text-sm font-semibold text-brand-600 dark:text-brand-300">
                      {netAmount != null ? formatLkr(netAmount) : '—'}
                    </p>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-gray-500 dark:text-gray-400">
                    {customerName ? (
                      <span className="truncate font-medium text-gray-700 dark:text-gray-200">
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
                  {draft.orderType === 'DELIVERY' && deliveryAddress ? (
                    <p className="mt-1 truncate text-xs text-gray-500 dark:text-gray-400">
                      {deliveryAddress}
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
            className={`w-full rounded-lg border px-3 py-3 text-left ${
              draft.id === activeOrderId
                ? 'border-brand-400 bg-brand-50 dark:border-brand-500 dark:bg-brand-500/15'
                : 'border-gray-200 bg-gray-50 hover:border-brand-300 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-brand-500/40'
            }`}
          >
            <div className="flex items-start gap-3">
              <span
                className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white dark:bg-gray-900 ${orderTypeMeta.iconClassName}`}
              >
                <OrderTypeIcon fontSize="small" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-gray-800 dark:text-gray-100">
                      {invoiceLabel}
                    </p>
                    <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                      {orderTypeMeta.label}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm font-semibold text-brand-600 dark:text-brand-300">
                    {netAmount != null ? formatLkr(netAmount) : '—'}
                  </p>
                </div>
                {customerName || customerPhone ? (
                  <div className="mt-2 text-sm text-gray-700 dark:text-gray-200">
                    {customerName ? (
                      <p className="truncate font-medium">{customerName}</p>
                    ) : null}
                    {customerPhone ? (
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                        <PhoneRoundedIcon sx={{ fontSize: 14 }} />
                        <span className="truncate">{customerPhone}</span>
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <p className="mt-2 text-xs italic text-gray-400 dark:text-gray-500">
                    No customer assigned
                  </p>
                )}
              </div>
            </div>
          </button>
        );
      })}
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
  isSubmitting: boolean;
  isCreatingCustomer: boolean;
  onCustomerSearchChange: (value: string) => void;
  onSelectCustomer: (customer: CustomerChoice) => void;
  onCreateCustomer: (
    name: string,
    mobileNumber: string,
    address: string,
  ) => void;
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
  ) => void;
  onCloseItemOptionsModal: () => void;
  onSubmitItemConfigurations: (
    configs: import('../domain/item-configuration').ItemConfigurationSubmit[],
  ) => void;
  onClosePaymentModal: () => void;
  onPay: (payments: SplitPaymentLine[]) => void;
  isExtraChargeModalOpen: boolean;
  extraCharges: { reason: string; amount: number }[];
  onCloseExtraChargeModal: () => void;
  onApplyExtraCharges: (charges: { reason: string; amount: number }[]) => void;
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
    onDiscountReasonChange,
    onApplyOrderDiscount,
    onApplyItemDiscount,
    onCloseItemOptionsModal,
    onSubmitItemConfigurations,
    onClosePaymentModal,
    onPay,
    isExtraChargeModalOpen,
    extraCharges,
    onCloseExtraChargeModal,
    onApplyExtraCharges,
  } = props;
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerMobile, setNewCustomerMobile] = useState('');

  const handleSelectPendingOrder = (draftId: string) => {
    onSwitchDraftOrder(draftId);
    onCloseOrdersModal();
  };

  const openTakeawayDeliveryCount =
    takeawayOrders.length + deliveryOrders.length;

  const handleSelectUnassignedDineIn = (draftId: string) => {
    onSwitchDraftOrder(draftId);
  };

  return (
    <>
      <Modal
        isOpen={isCustomerModalOpen}
        onClose={onCloseCustomerModal}
        className="mx-4 max-w-2xl p-5 dark:bg-gray-900"
      >
        <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">
          Customers
        </h3>
        {customersError ? (
          <div className="mt-3 rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-xs text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
            {customersError}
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
            onClick={() =>
              filteredCustomers[0] && onSelectCustomer(filteredCustomers[0])
            }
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
            placeholder="New customer name"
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
              onCreateCustomer(newCustomerName, newCustomerMobile, '');
              setNewCustomerName('');
              setNewCustomerMobile('');
            }}
            disabled={isCreatingCustomer}
            className="h-10 w-full"
          >
            {isCreatingCustomer ? 'Adding...' : 'Add'}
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
              <p className="text-sm font-medium text-gray-800 dark:text-gray-100">
                {customer.name}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {customer.mobileNumber || 'No mobile'}
              </p>
              {customer.address?.trim() ? (
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {customer.address.trim()}
                </p>
              ) : null}
            </button>
          ))}
        </div>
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
              tableOrder?.invoiceId?.trim() || tableOrder?.label.trim() || '';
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
                      <p className="mt-1 text-xs font-semibold text-brand-600 dark:text-brand-300">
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
        className="mx-4 max-w-2xl p-5 dark:bg-gray-900"
      >
        <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">
          Orders
        </h3>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          Take-away and delivery orders for this register.
        </p>
        <div className="mt-4 max-h-[480px] space-y-4 overflow-y-auto">
          {openTakeawayDeliveryCount === 0 ? (
            <div className="rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500 dark:border-gray-700">
              No active take-away or delivery orders.
            </div>
          ) : null}
          {takeawayOrders.length > 0 ? (
            <section>
              <div className="mb-2 flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-warning-50 text-warning-600 dark:bg-warning-500/10 dark:text-warning-400">
                  <PurchasesIcon fontSize="small" />
                </span>
                <h4 className="text-sm font-semibold text-gray-800 dark:text-gray-100">
                  Take-Away
                  <span className="ml-1.5 text-xs font-normal text-gray-500 dark:text-gray-400">
                    ({takeawayOrders.length})
                  </span>
                </h4>
              </div>
              <div className="space-y-2">
                <ActiveOrderDraftList
                  orders={takeawayOrders}
                  activeOrderId={activeOrderId}
                  emptyLabel="No active take-away orders."
                  onSelect={handleSelectPendingOrder}
                  variant="compact"
                />
              </div>
            </section>
          ) : null}
          {deliveryOrders.length > 0 ? (
            <section>
              <div className="mb-2 flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400">
                  <DeliveryIcon fontSize="small" />
                </span>
                <h4 className="text-sm font-semibold text-gray-800 dark:text-gray-100">
                  Delivery
                  <span className="ml-1.5 text-xs font-normal text-gray-500 dark:text-gray-400">
                    ({deliveryOrders.length})
                  </span>
                </h4>
              </div>
              <div className="space-y-2">
                <ActiveOrderDraftList
                  orders={deliveryOrders}
                  activeOrderId={activeOrderId}
                  emptyLabel="No active delivery orders."
                  onSelect={handleSelectPendingOrder}
                  variant="compact"
                />
              </div>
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
          onSubmitConfigurations={onSubmitItemConfigurations}
        />
      ) : null}

      <PaymentModal
        isOpen={isPaymentModalOpen}
        total={total}
        isSubmitting={isSubmitting}
        onClose={onClosePaymentModal}
        onPay={onPay}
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
    </>
  );
}
