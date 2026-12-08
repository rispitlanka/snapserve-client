'use client';
import React, { useRef, useEffect } from 'react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  className?: string;
  'aria-labelledby'?: string;
  children: React.ReactNode;
  showCloseButton?: boolean; // New prop to control close button visibility
  isFullscreen?: boolean; // Default to false for backwards compatibility
  /** When false, Escape and backdrop clicks do not call onClose (use with showCloseButton={false} for blocking flows). */
  allowDismiss?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  children,
  className,
  'aria-labelledby': labelledBy,
  showCloseButton = true, // Default to true for backwards compatibility
  isFullscreen = false,
  allowDismiss = true,
}) => {
  const modalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    if (isOpen && allowDismiss) {
      document.addEventListener('keydown', handleEscape);
    }

    return () => {
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, onClose, allowDismiss]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }

    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const contentClasses = isFullscreen
    ? 'w-full h-full'
    : 'relative w-full rounded-3xl bg-surface-base border border-transparent dark:border-border-default';

  return (
    <div className="modal fixed inset-0 z-99999 overflow-y-auto p-4 sm:p-6">
      {!isFullscreen && (
        <div
          className="fixed inset-0 h-full w-full bg-content-secondary/40 backdrop-blur-[32px] dark:bg-black/70"
          onClick={allowDismiss ? onClose : undefined}
          aria-hidden="true"
        />
      )}
      <div className="flex min-h-full items-start justify-center sm:items-center">
        <div
          ref={modalRef}
          className={`${contentClasses} my-auto max-h-[calc(100dvh-2rem)] w-full overflow-y-auto overscroll-contain ${className ?? ''}`}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-labelledby={labelledBy}
          aria-modal="true"
        >
          {showCloseButton && (
            <button
              onClick={onClose}
              className="absolute right-3 top-3 z-999 flex h-9.5 w-9.5 items-center justify-center rounded-full bg-surface-subtle text-content-muted transition-colors hover:bg-border-default hover:text-content-secondary dark:bg-surface-raised dark:text-content-muted dark:hover:bg-border-strong dark:hover:text-content-primary sm:right-6 sm:top-6 sm:h-11 sm:w-11"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M6.04289 16.5413C5.65237 16.9318 5.65237 17.565 6.04289 17.9555C6.43342 18.346 7.06658 18.346 7.45711 17.9555L11.9987 13.4139L16.5408 17.956C16.9313 18.3466 17.5645 18.3466 17.955 17.956C18.3455 17.5655 18.3455 16.9323 17.955 16.5418L13.4129 11.9997L17.955 7.4576C18.3455 7.06707 18.3455 6.43391 17.955 6.04338C17.5645 5.65286 16.9313 5.65286 16.5408 6.04338L11.9987 10.5855L7.45711 6.0439C7.06658 5.65338 6.43342 5.65338 6.04289 6.0439C5.65237 6.43442 5.65237 7.06759 6.04289 7.45811L10.5845 11.9997L6.04289 16.5413Z"
                  fill="currentColor"
                />
              </svg>
            </button>
          )}
          <div>{children}</div>
        </div>
      </div>
    </div>
  );
};
