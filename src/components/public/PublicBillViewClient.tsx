'use client';

import AppLoader from '@/components/common/AppLoader';
import Button from '@/components/ui/button/Button';
import { fetchPublicBillView, PublicBillApiError } from '@/lib/public-bill/api';
import { resolvePublicBillHtml } from '@/lib/public-bill/render-public-bill';
import { openPrintWindow } from '@/lib/print/openPrintWindow';
import { useCallback, useEffect, useState } from 'react';

type PublicBillViewClientProps = {
  orderId: string;
  restaurantId?: string;
  /** Signed `t` value from the share link. */
  shareToken?: string;
};

export default function PublicBillViewClient({
  orderId,
  restaurantId,
  shareToken,
}: PublicBillViewClientProps) {
  const [html, setHtml] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isPrinting, setIsPrinting] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setError('');
      setHtml('');

      try {
        const result = await fetchPublicBillView(
          orderId,
          restaurantId,
          shareToken,
        );
        if (cancelled) return;
        const billHtml = resolvePublicBillHtml(result);
        if (!billHtml.trim()) {
          setError('This bill preview is empty.');
          return;
        }
        setHtml(billHtml);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof PublicBillApiError) {
          setError(err.message);
        } else {
          setError(
            err instanceof Error ? err.message : 'Unable to load this bill.',
          );
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [orderId, restaurantId, shareToken]);

  const handlePrint = useCallback(() => {
    const trimmed = html.trim();
    if (!trimmed) return;

    setIsPrinting(true);
    try {
      openPrintWindow(trimmed, 'Bill');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to print bill.');
    } finally {
      window.setTimeout(() => setIsPrinting(false), 600);
    }
  }, [html]);

  if (isLoading) {
    return <AppLoader fullScreen message="Loading your bill..." />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#f4f1ea] dark:bg-gray-950">
      <header className="border-b border-gray-200 bg-white px-4 py-4 dark:border-gray-800 dark:bg-gray-900">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              Your Bill
            </h1>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Review your receipt below. You can print or save it from your
              browser.
            </p>
          </div>
          <Button
            type="button"
            onClick={handlePrint}
            disabled={isPrinting || !html.trim()}
          >
            {isPrinting ? 'Printing…' : 'Print'}
          </Button>
        </div>
      </header>

      <main className="flex flex-1 justify-center p-4">
        {error ? (
          <div className="mx-auto flex w-full max-w-lg flex-col items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 px-6 py-10 text-center dark:border-amber-900/50 dark:bg-amber-950/30">
            <p className="text-sm font-medium text-amber-900 dark:text-amber-100">
              {error}
            </p>
            <p className="mt-2 text-xs text-amber-800/80 dark:text-amber-200/80">
              If this link was sent recently, ask the restaurant to resend it.
            </p>
          </div>
        ) : html.trim() ? (
          <div className="w-full max-w-[80mm] rounded-sm bg-white shadow-lg ring-1 ring-gray-200/80 dark:ring-gray-700">
            <iframe
              title="Bill receipt"
              srcDoc={html}
              sandbox=""
              className="min-h-[min(720px,80vh)] w-full bg-white"
            />
          </div>
        ) : (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            No bill preview available.
          </p>
        )}
      </main>
    </div>
  );
}
