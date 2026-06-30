'use client';

import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';

type WhatsAppPhoneModalProps = {
  isOpen: boolean;
  value: string;
  isSubmitting?: boolean;
  onChange: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
};

export default function WhatsAppPhoneModal({
  isOpen,
  value,
  isSubmitting = false,
  onChange,
  onClose,
  onConfirm,
}: WhatsAppPhoneModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      className="mx-4 max-w-md p-5 dark:bg-gray-900"
    >
      <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">
        Share bill via WhatsApp
      </h3>
      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
        Enter the customer&apos;s mobile number with country code (e.g.
        94771234567).
      </p>
      <label
        htmlFor="whatsapp-phone-input"
        className="mt-4 block text-xs font-medium text-gray-600 dark:text-gray-300"
      >
        Phone number
      </label>
      <Input
        id="whatsapp-phone-input"
        type="tel"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="94771234567"
        className="mt-1.5 h-10!"
        disabled={isSubmitting}
      />
      <div className="mt-4 flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onClose}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={onConfirm}
          disabled={isSubmitting || !value.trim()}
        >
          {isSubmitting ? 'Opening…' : 'Continue'}
        </Button>
      </div>
    </Modal>
  );
}
