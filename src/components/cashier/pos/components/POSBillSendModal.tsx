'use client';

import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import type { DefaultBillPrintType } from '../state/pos.types';
import { useState } from 'react';

type POSBillSendModalProps = {
  isOpen: boolean;
  orderId: string;
  customerName?: string;
  customerMobile?: string;
  defaultBillPrintType: DefaultBillPrintType;
  isSubmitting?: boolean;
  onClose: () => void;
  onSendSoftCopy: (orderId: string, phone: string) => Promise<void>;
  onPrintHardCopy: () => void;
};

type ModalStep = 'CHOICE' | 'SOFTCOPY_FLOW';

export default function POSBillSendModal(props: POSBillSendModalProps) {
  if (!props.isOpen) return null;

  return (
    <POSBillSendModalContent
      key={`${props.orderId}:${props.customerMobile}:${props.defaultBillPrintType}`}
      {...props}
    />
  );
}

function POSBillSendModalContent({
  isOpen,
  orderId,
  customerName = '',
  customerMobile = '',
  defaultBillPrintType,
  isSubmitting = false,
  onClose,
  onSendSoftCopy,
  onPrintHardCopy,
}: POSBillSendModalProps) {
  const existingPhone = customerMobile.trim();
  const hasExistingCustomer = Boolean(existingPhone);
  const initialStep: ModalStep =
    defaultBillPrintType === 'ASK_EVERY_TIME' ? 'CHOICE' : 'SOFTCOPY_FLOW';

  const [step, setStep] = useState<ModalStep>(initialStep);
  const [phoneInput, setPhoneInput] = useState(existingPhone);
  const [validationError, setValidationError] = useState('');
  const [sending, setSending] = useState(false);

  const validatePhone = (raw: string): string | null => {
    const clean = raw
      .trim()
      .replace(/[\s\-+]/g, '')
      .replace(/\D/g, '');
    if (!clean) return 'Please enter a mobile number.';
    if (clean.length < 10 || clean.length > 15) {
      return 'Mobile number must be 10 to 15 digits.';
    }
    return null;
  };

  const handleSendBillClick = async () => {
    const targetPhone = hasExistingCustomer ? existingPhone : phoneInput;
    const error = validatePhone(targetPhone);
    if (error) {
      setValidationError(error);
      return;
    }

    setValidationError('');
    setSending(true);
    try {
      await onSendSoftCopy(orderId, targetPhone);
      onClose();
    } catch (err) {
      setValidationError(
        err instanceof Error ? err.message : 'Failed to send bill.',
      );
    } finally {
      setSending(false);
    }
  };

  const handleHardCopyClick = () => {
    onPrintHardCopy();
    onClose();
  };

  const isSendingDisabled = sending || isSubmitting;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      className="mx-4 max-w-md border-border-default bg-surface-base p-5 sm:p-6 dark:bg-gray-900"
    >
      {step === 'CHOICE' ? (
        <div className="space-y-4">
          <div className="text-left">
            <h3 className="text-lg font-semibold text-content-primary dark:text-gray-100">
              Bill Delivery Method
            </h3>
            <p className="mt-1 text-xs text-content-tertiary dark:text-gray-400">
              Choose how you would like to issue the bill for this order.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={handleHardCopyClick}
              disabled={isSendingDisabled}
              className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border border-border-default bg-surface-base p-3 text-center transition hover:border-brand-400 hover:bg-brand-50/50 dark:border-gray-800 dark:bg-gray-800 dark:hover:border-brand-500/50"
            >
              <span className="text-2xl">🖨️</span>
              <span className="text-sm font-semibold text-content-primary dark:text-gray-100">
                Hard Copy
              </span>
              <span className="text-[11px] text-content-tertiary dark:text-gray-400">
                Print physical bill
              </span>
            </button>

            <button
              type="button"
              onClick={() => setStep('SOFTCOPY_FLOW')}
              disabled={isSendingDisabled}
              className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border border-border-default bg-surface-base p-3 text-center transition hover:border-brand-400 hover:bg-brand-50/50 dark:border-gray-800 dark:bg-gray-800 dark:hover:border-brand-500/50"
            >
              <span className="text-2xl">📱</span>
              <span className="text-sm font-semibold text-content-primary dark:text-gray-100">
                Soft Copy
              </span>
              <span className="text-[11px] text-content-tertiary dark:text-gray-400">
                Send via WhatsApp
              </span>
            </button>
          </div>

          <div className="flex justify-end pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={isSendingDisabled}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="text-left">
            <h3 className="text-lg font-semibold text-content-primary dark:text-gray-100">
              Send Bill via WhatsApp
            </h3>
            <p className="mt-1 text-xs text-content-tertiary dark:text-gray-400">
              {hasExistingCustomer
                ? 'Send soft-copy bill directly to the selected customer.'
                : "Enter customer's WhatsApp mobile number."}
            </p>
          </div>

          {hasExistingCustomer ? (
            <div className="rounded-xl border border-brand-200 bg-brand-50/70 p-3.5 dark:border-brand-500/30 dark:bg-brand-500/10">
              <p className="text-xs font-medium text-brand-800 dark:text-brand-300">
                Selected Customer
              </p>
              <p className="mt-1 text-sm font-semibold text-content-primary dark:text-gray-100">
                {customerName.trim() || 'Customer'}
              </p>
              <p className="text-xs text-content-secondary dark:text-gray-300 font-mono mt-0.5">
                {existingPhone}
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label
                htmlFor="pos-bill-send-phone"
                className="block text-xs font-medium text-content-secondary dark:text-gray-300"
              >
                Customer Phone / WhatsApp Number
              </label>
              <Input
                id="pos-bill-send-phone"
                type="tel"
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(e.target.value);
                  if (validationError) setValidationError('');
                }}
                placeholder="e.g. 0771234567 or 94771234567"
                className="h-10! w-full"
                disabled={isSendingDisabled}
              />
            </div>
          )}

          {validationError ? (
            <p className="text-xs text-error-600 dark:text-error-400 font-medium">
              {validationError}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2">
            {defaultBillPrintType === 'ASK_EVERY_TIME' ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setStep('CHOICE')}
                disabled={isSendingDisabled}
              >
                Back
              </Button>
            ) : null}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={isSendingDisabled}
            >
              Cancel
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() => void handleSendBillClick()}
              disabled={
                isSendingDisabled ||
                (!hasExistingCustomer && !phoneInput.trim())
              }
            >
              {sending ? 'Sending Bill...' : 'Send Bill'}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
