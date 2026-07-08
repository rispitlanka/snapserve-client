'use client';

import Button from '@/components/ui/button/Button';
import {
  formatDateTimeForDisplay,
  formatLkr,
  formatSaleTypeLabel,
} from '@/lib/format';
import type { PublicOrder } from '@/lib/public-orders';
import { ReceiptIcon } from '@/icons';

type PublicOrderDetailsCardProps = {
  order: PublicOrder;
  showAddToPos?: boolean;
  isAddingToPos?: boolean;
  onAddToPos?: () => void;
  compact?: boolean;
};

export default function PublicOrderDetailsCard({
  order,
  showAddToPos = false,
  isAddingToPos = false,
  onAddToPos,
  compact = false,
}: PublicOrderDetailsCardProps) {
  return (
    <div
      className={`rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 ${compact ? 'p-4' : 'p-5'}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ReceiptIcon className="h-5 w-5 text-brand-500" />
            <h3 className="text-base font-semibold text-gray-900 dark:text-white">
              {order.customerName || 'Guest'}
            </h3>
            <span className="rounded-full bg-warning-500/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-warning-600 dark:text-warning-400">
              {order.status}
            </span>
          </div>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {formatSaleTypeLabel(order.saleType)} ·{' '}
            {formatLkr(order.totalAmount)}
          </p>
          {order.createdAt ? (
            <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">
              {formatDateTimeForDisplay(order.createdAt)}
            </p>
          ) : null}
        </div>
        {showAddToPos && onAddToPos ? (
          <Button
            type="button"
            size="sm"
            onClick={onAddToPos}
            disabled={isAddingToPos}
          >
            {isAddingToPos ? 'Opening POS...' : 'Add to POS'}
          </Button>
        ) : null}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-gray-50 p-3 dark:bg-gray-800/70">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Customer
          </p>
          <p className="mt-1 text-sm font-medium text-gray-900 dark:text-gray-100">
            {order.customerName || '—'}
          </p>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            {order.customerMobile || '—'}
          </p>
        </div>
        {order.deliveryAddress ? (
          <div className="rounded-xl bg-gray-50 p-3 dark:bg-gray-800/70">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Delivery Address
            </p>
            <p className="mt-1 text-sm text-gray-700 dark:text-gray-200">
              {order.deliveryAddress}
            </p>
          </div>
        ) : null}
      </div>

      {order.remarks ? (
        <div className="mt-3 rounded-xl border border-dashed border-gray-200 p-3 text-sm text-gray-700 dark:border-gray-700 dark:text-gray-200">
          <span className="font-medium text-gray-500 dark:text-gray-400">
            Remarks:{' '}
          </span>
          {order.remarks}
        </div>
      ) : null}

      <div className="mt-4">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
          Items
        </p>
        <div className="space-y-2">
          {order.lines.map((line) => (
            <div
              key={line.id}
              className="flex items-start justify-between gap-3 rounded-xl border border-gray-100 px-3 py-2 dark:border-gray-800"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                  {line.menuItemName}
                </p>
                {line.variantName ? (
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {line.variantName}
                  </p>
                ) : null}
                {line.addons.length > 0 ? (
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Add-ons: {line.addons.map((addon) => addon.name).join(', ')}
                  </p>
                ) : null}
              </div>
              <div className="shrink-0 text-right text-sm">
                <p className="font-medium text-gray-900 dark:text-gray-100">
                  x{line.quantity}
                </p>
                <p className="text-gray-500 dark:text-gray-400">
                  {formatLkr(line.unitPrice)}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
