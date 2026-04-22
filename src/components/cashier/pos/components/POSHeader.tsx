import Button from "@/components/ui/button/Button";
import type { OrderType, WaiterOption } from "../state/pos.types";

type POSHeaderProps = {
  businessId: string;
  resolvedRegisterId: string;
  registerDisplayLabel: string;
  orderType: OrderType;
  selectedTableName: string;
  selectedWaiterId: string;
  waiters: WaiterOption[];
  waitersError: string;
  orderTypeLabel: Record<OrderType, string>;
  onToggleMenu: () => void;
  onOrderTypeChange: (value: OrderType) => void;
  onOpenTableModal: () => void;
  onWaiterChange: (value: string) => void;
  onOpenCustomerModal: () => void;
  onOpenOrdersModal: () => void;
};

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
    orderTypeLabel,
    onToggleMenu,
    onOrderTypeChange,
    onOpenTableModal,
    onWaiterChange,
    onOpenCustomerModal,
    onOpenOrdersModal,
  } = props;

  return (
    <div className="mb-3 flex flex-col gap-2 rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900 md:flex-row md:items-center md:justify-between">
      <div className="flex flex-col gap-0.5">
        <p className="text-lg font-semibold tracking-wide">{businessId}</p>
        {resolvedRegisterId ? (
          <p className="text-xs font-medium text-success-600 dark:text-success-400">Register: {registerDisplayLabel}</p>
        ) : (
          <p className="text-xs font-medium text-warning-500 dark:text-warning-400">
            No register selected — visit Cashier Dashboard to pick a terminal
          </p>
        )}
      </div>
      <div className="flex flex-col items-stretch gap-2 md:flex-row md:items-center">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4 md:w-[720px]">
          <Button type="button" variant="outline" onClick={onToggleMenu} className="h-10 justify-center">
            Menu
          </Button>
          <select
            value={orderType}
            onChange={(e) => onOrderTypeChange(e.target.value as OrderType)}
            className="h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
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
            className="h-10 rounded-lg border border-gray-300 bg-white px-3 text-left text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
          >
            {selectedTableName || "Table"}
          </button>
          <select
            value={selectedWaiterId}
            onChange={(e) => onWaiterChange(e.target.value)}
            className="h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
          >
            <option value="">Waiter</option>
            {waiters.map((waiter) => (
              <option key={waiter.id} value={waiter.id}>
                {waiter.name}
              </option>
            ))}
          </select>
        </div>
        {waitersError ? <p className="text-xs text-error-500 dark:text-error-400">{waitersError}</p> : null}
        <div className="flex items-center gap-2 md:pl-2">
          <button
            type="button"
            onClick={onOpenTableModal}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
          >
            Tables
          </button>
          <button
            type="button"
            onClick={onOpenCustomerModal}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
          >
            Customers
          </button>
          <button
            type="button"
            onClick={onOpenOrdersModal}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
          >
            Orders
          </button>
        </div>
      </div>
    </div>
  );
}
