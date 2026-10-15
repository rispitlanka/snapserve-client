'use client';

import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { useState } from 'react';
import { ORDER_DESCRIPTION_MAX_LENGTH } from '../domain/order-descriptions';

type SubmitOrderModalProps = {
  initialDescription?: string;
  onClose: () => void;
  /** `undefined` keeps any existing description; `''` removes it. */
  onSubmit: (description?: string) => void;
};

/** Mount only while open so the field resets from `initialDescription` each time. */
export default function SubmitOrderModal({
  initialDescription = '',
  onClose,
  onSubmit,
}: SubmitOrderModalProps) {
  const [description, setDescription] = useState(initialDescription);

  return (
    <Modal
      isOpen
      onClose={onClose}
      className="mx-4 max-w-md bg-surface-base p-5"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(description.trim());
        }}
      >
        <h3 className="text-lg font-semibold text-content-primary">
          Submit order
        </h3>
        <p className="mt-1 text-sm text-content-tertiary">
          Add a short description to recognise this order in the Orders list. It
          is saved on this device only.
        </p>
        <label
          htmlFor="pos-order-description"
          className="mt-4 block text-xs font-medium text-content-secondary"
        >
          Description (optional)
        </label>
        <Input
          id="pos-order-description"
          type="text"
          value={description}
          onChange={(event) =>
            setDescription(
              event.target.value.slice(0, ORDER_DESCRIPTION_MAX_LENGTH),
            )
          }
          placeholder="e.g. Blue shirt, window seat"
          autoComplete="off"
          className="mt-1.5 h-10!"
        />
        <p className="mt-1 text-right text-[11px] text-content-muted">
          {description.length}/{ORDER_DESCRIPTION_MAX_LENGTH}
        </p>
        <div className="mt-3 flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onSubmit(undefined)}
          >
            Skip
          </Button>
          <Button type="submit" size="sm">
            Submit
          </Button>
        </div>
      </form>
    </Modal>
  );
}
