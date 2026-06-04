"use client";

import Button from "@/components/ui/button/Button";
import type { GlobalTemplateType } from "@/lib/print-templates/admin-api";
import {
  EMPTY_PREVIEW_MESSAGE,
  GLOBAL_TEMPLATE_EMPTY_HINT,
  GLOBAL_TEMPLATE_PREVIEW_NOTE,
} from "@/lib/print-templates/constants";
import { buildGlobalTemplatePreviewHtml } from "@/lib/print-templates/global-template-preview";
import { useMemo } from "react";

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

export type PrintConfigPreviewPaneProps = {
  templateType: GlobalTemplateType;
  editorContent: string;
  isLoadingTemplate: boolean;
  showEmptyPlaceholder: boolean;
  previewKey: number;
  onRefreshPreview: () => void;
};

export default function PrintConfigPreviewPane({
  templateType,
  editorContent,
  isLoadingTemplate,
  showEmptyPlaceholder,
  previewKey,
  onRefreshPreview,
}: PrintConfigPreviewPaneProps) {
  const previewResult = useMemo(
    () => buildGlobalTemplatePreviewHtml(templateType, editorContent),
    [templateType, editorContent]
  );

  const previewAlertMessage = useMemo(() => {
    if (showEmptyPlaceholder) return null;
    if (previewResult.mode === "error") return previewResult.message;
    return null;
  }, [previewResult, showEmptyPlaceholder]);

  const displayPreviewHtml =
    previewResult.mode === "error" ? "" : previewResult.html;

  return (
    <div className="flex min-h-[min(640px,78vh)] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-white/3">
      <div className="min-h-0 flex-1 overflow-auto bg-[#f4f1ea] dark:bg-gray-950">
        {previewAlertMessage ? (
          <div
            className="mx-4 mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-300"
            role="alert"
          >
            {previewAlertMessage}
          </div>
        ) : null}

        <div className="flex min-h-[min(560px,72vh)] justify-center p-6">
          {isLoadingTemplate ? (
            <div className="w-full max-w-[80mm]">
              <PanelSkeleton />
            </div>
          ) : showEmptyPlaceholder ? (
            <div className="flex min-h-[320px] w-full max-w-[80mm] flex-col items-center justify-center rounded-lg border border-dashed border-gray-300 bg-white/90 px-6 py-10 text-center shadow-sm dark:border-gray-700 dark:bg-gray-900/80">
              <p className="text-sm text-gray-600 dark:text-gray-400">
                {EMPTY_PREVIEW_MESSAGE}
              </p>
              <p className="mt-2 text-xs text-gray-500 dark:text-gray-500">
                {GLOBAL_TEMPLATE_EMPTY_HINT}
              </p>
            </div>
          ) : (
            <div className="w-full max-w-[80mm] shrink-0 rounded-sm bg-white shadow-lg ring-1 ring-gray-200/80 dark:ring-gray-700">
              <iframe
                key={`${templateType}-${previewKey}`}
                title={`${templateType} live preview`}
                srcDoc={
                  displayPreviewHtml ||
                  "<!DOCTYPE html><html><body></body></html>"
                }
                sandbox=""
                className="min-h-[min(520px,70vh)] w-full bg-white"
              />
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 p-4 dark:border-gray-800">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRefreshPreview}
          aria-label="Refresh preview"
        >
          Refresh preview
        </Button>
        {previewResult.mode === "compiled" ? (
          <span className="text-xs text-emerald-600 dark:text-emerald-400">
            Handlebars preview (default settings)
          </span>
        ) : previewResult.mode === "raw" ? (
          <span className="text-xs text-gray-500 dark:text-gray-400">
            Static HTML preview (no Handlebars detected)
          </span>
        ) : null}
        <span className="w-full text-xs text-gray-500 dark:text-gray-500">
          {GLOBAL_TEMPLATE_PREVIEW_NOTE}
        </span>
      </div>
    </div>
  );
}
