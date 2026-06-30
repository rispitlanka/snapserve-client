import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { DeliveryIcon, PendingIcon, PurchasesIcon, UserIcon } from '@/icons';
import { formatSaleTypeLabel } from '@/lib/format';
import PhoneRoundedIcon from '@mui/icons-material/PhoneRounded';
import type { SvgIconComponent } from '@mui/icons-material';
import { useState } from 'react';
import { computeDraftOrderNetTotal } from '../state/pos.selectors';
import type {
  ActiveDraftOrder,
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

function getDraftCustomerDisplay(draft: ActiveDraftOrder) {
  const name =
    draft.selectedCustomer?.name?.trim() || draft.deliveryCustomerName.trim();
  const phone =
    draft.selectedCustomer?.mobileNumber?.trim() ||
    draft.deliveryCustomerMobile.trim();
  return { name, phone };
}

function getDraftOrderTypeMeta(draft: ActiveDraftOrder): {
  label: string;
  Icon: SvgIconComponent;
  iconClassName: string;
} {
  if (draft.orderType === 'DINEIN' && !draft.selectedTable) {
    return {
      label: 'Take-Away (Dine-In Queue)',
      Icon: PendingIcon,
      iconClassName: 'text-warning-600 dark:text-warning-400',
    };
  }
  if (draft.orderType === 'DELIVERY') {
    return {
      label: formatSaleTypeLabel('DELIVERY'),
      Icon: DeliveryIcon,
      iconClassName: 'text-brand-600 dark:text-brand-400',
    };
  }
  return {
    label: formatSaleTypeLabel(draft.orderType as OrderType),
    Icon: PurchasesIcon,
    iconClassName: 'text-gray-600 dark:text-gray-300',
  };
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
  selectedTable: string;
  activeOrders: ActiveDraftOrder[];
  activeOrderId: string;
  nonDineInOrders: ActiveDraftOrder[];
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
  serviceChargeEnabled: boolean;
  serviceChargeType: 'PERCENTAGE' | 'FIXED';
  serviceChargeValue: number;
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
    selectedTable,
    activeOrders,
    activeOrderId,
    nonDineInOrders,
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
    serviceChargeEnabled,
    serviceChargeType,
    serviceChargeValue,
  } = props;
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerMobile, setNewCustomerMobile] = useState('');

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
            const computedStatus: TableStatus =
              table.status === 'INACTIVE'
                ? 'INACTIVE'
                : occupiedDineInTableIds.has(table.id)
                  ? 'OCCUPIED'
                  : 'AVAILABLE';
            return (
              <button
                key={table.id}
                type="button"
                className={`rounded-xl border p-3 text-left ${tableStatusClass[computedStatus]} ${
                  selectedTable === table.id ? 'ring-2 ring-brand-400/70' : ''
                }`}
                disabled={computedStatus === 'INACTIVE'}
                onClick={() => {
                  const existingDraft = activeOrders.find(
                    (order) =>
                      order.orderType === 'DINEIN' &&
                      order.selectedTable === table.id &&
                      order.orderItems.length > 0,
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
          Delivery & Take-Away Orders
        </h3>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          Dine-in orders without a table are shown here as takeaway queue items
          until a table is assigned.
        </p>
        <div className="mt-4 max-h-[420px] space-y-2 overflow-y-auto">
          {nonDineInOrders.length === 0 ? (
            <div className="rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500 dark:border-gray-700">
              No active delivery or take-away orders.
            </div>
          ) : (
            nonDineInOrders.map((draft) =>
              (() => {
                const netTotal = computeDraftOrderNetTotal(draft, {
                  serviceChargeEnabled,
                  serviceChargeType,
                  serviceChargeValue,
                });
                const { name: customerName, phone: customerPhone } =
                  getDraftCustomerDisplay(draft);
                const orderTypeMeta = getDraftOrderTypeMeta(draft);
                const OrderTypeIcon = orderTypeMeta.Icon;

                return (
                  <button
                    key={draft.id}
                    type="button"
                    onClick={() => {
                      onSwitchDraftOrder(draft.id);
                      onCloseOrdersModal();
                    }}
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
                              {draft.label}
                            </p>
                            <p className="mt-0.5 text-xs font-medium text-gray-500 dark:text-gray-400">
                              {orderTypeMeta.label}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full bg-gray-200 px-2 py-0.5 text-[11px] font-medium text-gray-600 dark:bg-gray-700 dark:text-gray-300">
                            {draft.orderItems.length} items
                          </span>
                        </div>

                        {customerName || customerPhone ? (
                          <div className="mt-2 space-y-1 rounded-lg border border-gray-200 bg-white px-2.5 py-2 dark:border-gray-600 dark:bg-gray-900/60">
                            {customerName ? (
                              <p className="flex items-center gap-1.5 text-sm font-medium text-gray-800 dark:text-gray-100">
                                <UserIcon
                                  fontSize="inherit"
                                  className="shrink-0 text-gray-500 dark:text-gray-400"
                                />
                                <span className="truncate">{customerName}</span>
                              </p>
                            ) : null}
                            {customerPhone ? (
                              <p className="flex items-center gap-1.5 text-sm text-gray-600 dark:text-gray-300">
                                <PhoneRoundedIcon
                                  sx={{ fontSize: 16 }}
                                  className="shrink-0 text-gray-500 dark:text-gray-400"
                                />
                                <span className="truncate">
                                  {customerPhone}
                                </span>
                              </p>
                            ) : null}
                          </div>
                        ) : (
                          <p className="mt-2 text-xs italic text-gray-400 dark:text-gray-500">
                            No customer assigned
                          </p>
                        )}

                        {draft.discountPercent > 0 ||
                        draft.discountFixedAmount > 0 ? (
                          <p className="mt-2 text-xs text-error-500">
                            Discount:{' '}
                            {draft.discountType === 'PERCENT'
                              ? `${draft.discountPercent}%`
                              : `LKR ${draft.discountFixedAmount.toFixed(2)}`}
                          </p>
                        ) : null}
                        {draft.extraCharges.length > 0 ? (
                          <div className="mt-1 space-y-0.5">
                            {draft.extraCharges.map((ec, idx) => (
                              <p
                                key={`${draft.id}-ec-${idx}`}
                                className="text-xs text-gray-500 dark:text-gray-400"
                              >
                                + {ec.reason}: LKR {ec.amount.toFixed(2)}
                              </p>
                            ))}
                          </div>
                        ) : null}

                        <p className="mt-2 text-sm font-semibold text-brand-600 dark:text-brand-300">
                          Total: LKR {netTotal.toFixed(2)}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })(),
            )
          )}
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
