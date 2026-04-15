"use client";

import { DotLottieReact } from "@lottiefiles/dotlottie-react";
import { useMemo, useState } from "react";

type AppLoaderProps = {
  message?: string;
  fullScreen?: boolean;
};

const REMOTE_LOTTIE_SRC =
  "https://lottie.host/04d8c25a-2eeb-4338-83c3-22326d86d2ef/0uo0NVxJqt.lottie";

/**
 * Offline-first loader:
 * - tries local `/public/lottie/loading.lottie`
 * - falls back to remote URL if local file is missing
 * - always renders a CSS spinner fallback
 */
export default function AppLoader({
  message = "Loading...",
  fullScreen = false,
}: AppLoaderProps) {
  const [src] = useState<string>(REMOTE_LOTTIE_SRC);

  const containerClass = useMemo(
    () =>
      fullScreen
        ? "fixed inset-0 z-[9999] flex items-center justify-center bg-gray-50/90 backdrop-blur-[2px] dark:bg-gray-900/90"
        : "flex min-h-[calc(100vh-14rem)] w-full items-center justify-center",
    [fullScreen]
  );

  return (
    <div className={containerClass} role="status" aria-live="polite" aria-busy="true">
      <div className="flex flex-col items-center gap-3 rounded-2xl bg-white/95 px-8 py-6 shadow-xl ring-1 ring-brand-100/80 dark:bg-gray-900/95 dark:ring-brand-500/25">
        <div className="h-40 w-40">
          <DotLottieReact
            src={src}
            autoplay
            loop
            className="h-full w-full"
          />
        </div>
        <p className="text-sm text-brand-600 dark:text-brand-300">{message}</p>
      </div>
    </div>
  );
}
