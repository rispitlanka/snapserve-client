'use client';

import Button from '@/components/ui/button/Button';
import {
  SUPPORT_CONTACT_NAME,
  SUPPORT_WHATSAPP_PHONE,
  buildSupportWhatsAppMessage,
} from '@/lib/support/contact';
import { openWhatsAppShare } from '@/lib/whatsapp/pos-bill-share';
import toast from 'react-hot-toast';

export default function SupportClient() {
  const handleWhatsAppSupport = () => {
    try {
      openWhatsAppShare(SUPPORT_WHATSAPP_PHONE, buildSupportWhatsAppMessage());
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Could not open WhatsApp. Please try again.',
      );
    }
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/3">
      <div className="border-b border-gray-200 px-5 py-4 dark:border-gray-800 sm:px-6">
        <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
          Support
        </h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          Get help from our team when you need it.
        </p>
      </div>

      <div className="p-5 sm:p-6">
        <div className="max-w-xl rounded-xl border border-gray-200 p-5 dark:border-gray-800">
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Contact us on WhatsApp
          </p>
          <p className="mt-2 text-lg font-semibold text-gray-800 dark:text-white/90">
            {SUPPORT_CONTACT_NAME}
          </p>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
            {SUPPORT_WHATSAPP_PHONE}
          </p>

          <Button
            type="button"
            size="sm"
            onClick={handleWhatsAppSupport}
            className="mt-4 bg-[#25D366] hover:bg-[#1ebe5d]"
            startIcon={
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.435 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
              </svg>
            }
          >
            Message on WhatsApp
          </Button>
        </div>
      </div>
    </div>
  );
}
