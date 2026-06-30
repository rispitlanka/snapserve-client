'use client';

import type { GlobalTemplateType } from '@/lib/print-templates/admin-api';
import {
  EMPTY_PREVIEW_MESSAGE,
  GLOBAL_TEMPLATE_EMPTY_HINT,
} from '@/lib/print-templates/constants';
import { buildGlobalTemplatePreviewHtml } from '@/lib/print-templates/global-template-preview';
import { useMemo } from 'react';

const PanelSkeleton = () => (
  <div className="animate-pulse space-y-3" aria-hidden="true">
    {Array.from({ length: 8 }).map((_, index) => (
      <div
        key={index}
        className="h-4 rounded-lg bg-gray-200 dark:bg-gray-800"
        style={{ width: `${88 - index * 8}%` }}
      />
    ))}
    <div className="mt-4 h-64 rounded-2xl bg-gray-100 dark:bg-gray-800/80" />
  </div>
);

export type PrintConfigPreviewSyncStatus = 'unsaved' | 'saved' | 'empty';

export type PrintConfigPreviewPaneProps = {
  templateType: GlobalTemplateType;
  editorContent: string;
  isLoadingTemplate: boolean;
  showEmptyPlaceholder: boolean;
  previewKey: number;
  syncStatus: PrintConfigPreviewSyncStatus;
};

const syncStatusLabel: Record<PrintConfigPreviewSyncStatus, string> = {
  unsaved: 'Unsaved',
  saved: 'Synced',
  empty: 'Not configured',
};

const syncStatusClass: Record<PrintConfigPreviewSyncStatus, string> = {
  unsaved:
    'bg-amber-50 text-amber-700 ring-amber-200/80 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/20',
  saved:
    'bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20',
  empty:
    'bg-gray-100 text-gray-600 ring-gray-200/80 dark:bg-gray-800 dark:text-gray-300 dark:ring-gray-700',
};

export default function PrintConfigPreviewPane({
  templateType,
  editorContent,
  isLoadingTemplate,
  showEmptyPlaceholder,
  previewKey,
  syncStatus,
}: PrintConfigPreviewPaneProps) {
  const previewResult = useMemo(
    () => buildGlobalTemplatePreviewHtml(templateType, editorContent),
    [templateType, editorContent],
  );

  const previewAlertMessage = useMemo(() => {
    if (showEmptyPlaceholder) return null;
    if (previewResult.mode === 'error') return previewResult.message;
    return null;
  }, [previewResult, showEmptyPlaceholder]);

  const displayPreviewHtml =
    previewResult.mode === 'error' ? '' : previewResult.html;

  const previewModeHint =
    previewResult.mode === 'compiled'
      ? 'Handlebars · default settings'
      : previewResult.mode === 'raw'
        ? 'Static HTML'
        : null;

  return (
    <div className="flex min-h-[min(640px,78vh)] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-gray-800 dark:text-white/90">
            Live Preview (80mm Thermal)
          </h2>
          {previewModeHint ? (
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              {previewModeHint}
            </p>
          ) : null}
        </div>
        <span
          className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${syncStatusClass[syncStatus]}`}
          aria-live="polite"
        >
          {syncStatus === 'saved' ? (
            <span
              className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500"
              aria-hidden="true"
            />
          ) : null}
          {syncStatusLabel[syncStatus]}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-auto bg-[#1e2430] dark:bg-gray-950">
        {previewAlertMessage ? (
          <div
            className="mx-4 mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-300"
            role="alert"
          >
            {previewAlertMessage}
          </div>
        ) : null}

        <div className="flex min-h-full justify-center p-6">
          {isLoadingTemplate ? (
            <div className="w-full max-w-[80mm]">
              <PanelSkeleton />
            </div>
          ) : showEmptyPlaceholder ? (
            <div className="flex min-h-[320px] w-full max-w-[80mm] flex-col items-center justify-center rounded-lg border border-dashed border-gray-500/40 bg-white/95 px-6 py-10 text-center shadow-sm dark:border-gray-600 dark:bg-gray-900/80">
              <p className="text-sm text-gray-600 dark:text-gray-400">
                {EMPTY_PREVIEW_MESSAGE}
              </p>
              <p className="mt-2 text-xs text-gray-500 dark:text-gray-500">
                {GLOBAL_TEMPLATE_EMPTY_HINT}
              </p>
            </div>
          ) : (
            <div className="w-full max-w-[80mm] shrink-0 rounded-sm bg-white shadow-2xl ring-1 ring-white/10">
              <iframe
                key={`${templateType}-${previewKey}`}
                title={`${templateType} live preview`}
                srcDoc={
                  displayPreviewHtml ||
                  '<!DOCTYPE html><html><body></body></html>'
                }
                sandbox=""
                className="min-h-[min(520px,70vh)] w-full bg-white"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
