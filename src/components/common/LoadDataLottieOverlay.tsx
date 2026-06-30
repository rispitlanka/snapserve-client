'use client';

import { DotLottieReact } from '@lottiefiles/dotlottie-react';
import { useCallback, useEffect, useRef, useState } from 'react';

const REMOTE_LOTTIE_ANIMATION_URL =
  'https://lottie.host/04d8c25a-2eeb-4338-83c3-22326d86d2ef/0uo0NVxJqt.lottie';

const LOAD_DURATION_MS = 2500;
const FADE_MS = 320;

/**
 * Button-triggered loading flow using the `dotlottie-wc` web component (LottieFiles CDN).
 * Overlay and animation stay hidden until "Load Data" is clicked.
 */
export default function LoadDataLottieOverlay() {
  const [isBusy, setIsBusy] = useState(false);
  const [overlayMounted, setOverlayMounted] = useState(false);
  const [overlayShown, setOverlayShown] = useState(false);
  const [animationSrc] = useState<string>(REMOTE_LOTTIE_ANIMATION_URL);
  const loadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (loadTimerRef.current) clearTimeout(loadTimerRef.current);
    };
  }, []);

  const finishClosing = useCallback(() => {
    setOverlayMounted(false);
    setIsBusy(false);
  }, []);

  const handleOverlayTransitionEnd = useCallback(
    (event: React.TransitionEvent<HTMLDivElement>) => {
      if (event.target !== event.currentTarget) return;
      if (event.propertyName !== 'opacity') return;
      if (!overlayShown && overlayMounted) finishClosing();
    },
    [overlayShown, overlayMounted, finishClosing],
  );

  const handleLoadData = useCallback(() => {
    if (isBusy) return;

    setIsBusy(true);
    setOverlayMounted(true);
    setOverlayShown(false);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => setOverlayShown(true));
    });

    if (loadTimerRef.current) clearTimeout(loadTimerRef.current);
    loadTimerRef.current = setTimeout(() => {
      loadTimerRef.current = null;
      setOverlayShown(false);
    }, LOAD_DURATION_MS);
  }, [isBusy]);

  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center gap-6 p-8">
      <button
        type="button"
        onClick={handleLoadData}
        disabled={isBusy}
        className="rounded-xl bg-brand-500 px-8 py-3.5 text-sm font-semibold tracking-tight text-white shadow-lg shadow-brand-500/25 transition hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-brand-500 dark:shadow-brand-500/20 dark:hover:bg-brand-600 dark:focus-visible:outline-brand-500"
      >
        Load Data
      </button>

      {overlayMounted ? (
        <div
          className="fixed inset-0 z-100 flex items-center justify-center bg-slate-900/45 p-6 backdrop-blur-[2px] transition-opacity duration-320 ease-out dark:bg-black/55"
          style={{ opacity: overlayShown ? 1 : 0 }}
          onTransitionEnd={handleOverlayTransitionEnd}
          role="status"
          aria-live="polite"
          aria-busy={overlayShown}
        >
          <div
            className="flex max-w-[min(100%,20rem)] flex-col items-center justify-center rounded-2xl bg-white/95 px-10 py-8 shadow-2xl ring-1 ring-brand-100/80 transition-all duration-320 ease-out dark:bg-gray-900/95 dark:ring-brand-500/25"
            style={{
              opacity: overlayShown ? 1 : 0,
              transform: overlayShown
                ? 'translateY(0) scale(1)'
                : 'translateY(8px) scale(0.98)',
              transitionDuration: `${FADE_MS}ms`,
            }}
          >
            <div className="relative flex h-44 w-44 items-center justify-center">
              {/* Light plate + brightness(0) = solid black spoon regardless of multi-color source art. */}
              <div className="flex h-40 w-40 items-center justify-center rounded-2xl bg-white shadow-inner ring-1 ring-black/5 dark:bg-white/95 dark:ring-white/10">
                <div className="h-36 w-36 brightness-0 contrast-125">
                  <DotLottieReact
                    src={animationSrc}
                    autoplay
                    loop
                    className="h-36 w-36"
                  />
                </div>
              </div>
              <span
                className="pointer-events-none absolute inset-0 m-auto h-10 w-10 animate-spin rounded-full border-2 border-black border-t-transparent opacity-75"
                aria-hidden
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
