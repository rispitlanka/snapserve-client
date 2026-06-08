"use client";

import Button from "@/components/ui/button/Button";
import { Modal } from "@/components/ui/modal";

type ReceiptPreviewModalProps = {
  isOpen: boolean;
  title: string;
  html: string;
  isPrinting?: boolean;
  onClose: () => void;
  onPrint: () => void;
};

export default function ReceiptPreviewModal({
  isOpen,
  title,
  html,
  isPrinting = false,
  onClose,
  onPrint,
}: ReceiptPreviewModalProps) {
  const previewHtml = html.trim();

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      showCloseButton={false}
      className="m-4 flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden p-0"
    >
      <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-gray-800">
        <div>
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">{title}</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Review the receipt, then click Print to open the browser print dialog.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={isPrinting}>
            Close
          </Button>
          <Button type="button" onClick={onPrint} disabled={isPrinting || !previewHtml}>
            {isPrinting ? "Printing…" : "Print"}
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto bg-[#f4f1ea] p-4 dark:bg-gray-950">
        {previewHtml ? (
          <div className="mx-auto w-full max-w-[80mm] rounded-sm bg-white shadow-lg ring-1 ring-gray-200/80 dark:ring-gray-700">
            <iframe
              title={`${title} preview`}
              srcDoc={previewHtml}
              sandbox=""
              className="min-h-[min(560px,68vh)] w-full bg-white"
            />
          </div>
        ) : (
          <div className="flex min-h-[320px] items-center justify-center text-sm text-gray-500 dark:text-gray-400">
            No preview available.
          </div>
        )}
      </div>
    </Modal>
  );
}
