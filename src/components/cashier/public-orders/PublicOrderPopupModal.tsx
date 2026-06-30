'use client';

import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import type { PublicOrder } from '@/lib/public-orders';
import PublicOrderDetailsCard from './PublicOrderDetailsCard';

type PublicOrderPopupModalProps = {
  order: PublicOrder | null;
  isOpen: boolean;
  isAddingToPos?: boolean;
  isDeclining?: boolean;
  onClose: () => void;
  onAddToPos: (order: PublicOrder) => void;
  onDecline: (order: PublicOrder) => void;
  onViewAll: () => void;
};

export default function PublicOrderPopupModal({
  order,
  isOpen,
  isAddingToPos = false,
  isDeclining = false,
  onClose,
  onAddToPos,
  onDecline,
  onViewAll,
}: PublicOrderPopupModalProps) {
  if (!order) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="max-w-2xl p-5 sm:p-6">
      <div className="pr-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-600 dark:text-brand-400">
          New public order
        </p>
        <h2 className="mt-1 text-xl font-semibold text-gray-900 dark:text-white">
          Incoming online order
        </h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Review the customer and items, then add this order to POS.
        </p>
      </div>

      <div className="mt-4">
        <PublicOrderDetailsCard order={order} compact />
      </div>

      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onViewAll}>
          View all public orders
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onDecline(order)}
          disabled={isAddingToPos || isDeclining}
          className="!text-red-600 hover:!bg-red-50 dark:!text-red-400 dark:hover:!bg-red-950/20"
        >
          {isDeclining ? 'Declining...' : 'Decline'}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          Dismiss
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={() => onAddToPos(order)}
          disabled={isAddingToPos || isDeclining}
        >
          {isAddingToPos ? 'Opening POS...' : 'Add to POS'}
        </Button>
      </div>
    </Modal>
  );
}
