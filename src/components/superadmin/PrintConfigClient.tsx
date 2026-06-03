"use client";

import AppLoader from "@/components/common/AppLoader";
import Button from "@/components/ui/button/Button";
import { Modal } from "@/components/ui/modal";
import { useTheme } from "@/context/ThemeContext";
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from "@/lib/auth";
import {
  fetchGlobalTemplate,
  uploadGlobalTemplate,
  type GlobalTemplateType,
} from "@/lib/print-templates/admin-api";
import {
  DEFAULT_TEMPLATE_TYPE,
  EMPTY_PREVIEW_MESSAGE,
  MAX_TEMPLATE_SIZE_BYTES,
  SUCCESS_MESSAGE,
  TEMPLATE_TYPE_OPTIONS,
} from "@/lib/print-templates/constants";
import type { editor as MonacoEditorType } from "monaco-editor";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDropzone } from "react-dropzone";
import toast from "react-hot-toast";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
});

type TemplateState = Record<GlobalTemplateType, string>;
type BoolByType = Record<GlobalTemplateType, boolean>;

const emptyByType = (): TemplateState => ({ KOT: "", BILL: "" });
const falseByType = (): BoolByType => ({ KOT: false, BILL: false });

const normalizeHtml = (value: string): string => value.trim();

const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
};

const PanelSkeleton = ({ lines = 4 }: { lines?: number }) => (
  <div className="animate-pulse space-y-3" aria-hidden="true">
    {Array.from({ length: lines }).map((_, index) => (
      <div
        key={index}
        className="h-4 rounded-lg bg-gray-200 dark:bg-gray-800"
        style={{ width: `${88 - index * 12}%` }}
      />
    ))}
    <div className="mt-4 h-64 rounded-2xl bg-gray-100 dark:bg-gray-800/80" />
  </div>
);

export default function PrintConfigClient() {
  const router = useRouter();
  const { theme } = useTheme();
  const monacoRef = useRef<MonacoEditorType.IStandaloneCodeEditor | null>(null);
  const loadedFromApiRef = useRef<BoolByType>(falseByType());

  const [ready, setReady] = useState(false);
  const [isLoadingTemplate, setIsLoadingTemplate] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedType, setSelectedType] =
    useState<GlobalTemplateType>(DEFAULT_TEMPLATE_TYPE);
  const [editorContentByType, setEditorContentByType] =
    useState<TemplateState>(emptyByType);
  const [savedContentByType, setSavedContentByType] =
    useState<TemplateState>(emptyByType);
  const [configuredByType, setConfiguredByType] = useState<BoolByType>(falseByType);
  const [loadedFromApiByType, setLoadedFromApiByType] =
    useState<BoolByType>(falseByType);
  const [addTemplateOpen, setAddTemplateOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    size: number;
  } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [confirmRefreshOpen, setConfirmRefreshOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const currentEditorContent = editorContentByType[selectedType];
  const currentSavedContent = savedContentByType[selectedType];
  const hasUnsavedChanges =
    normalizeHtml(currentEditorContent) !== normalizeHtml(currentSavedContent);

  const previewHtml = currentEditorContent.trim();
  const showEmptyPlaceholder =
    loadedFromApiByType[selectedType] &&
    !previewHtml &&
    !configuredByType[selectedType];

  const themeName = theme === "dark" ? "vs-dark" : "vs";

  useEffect(() => {
    loadedFromApiRef.current = loadedFromApiByType;
  }, [loadedFromApiByType]);

  const loadTemplate = useCallback(
    async (type: GlobalTemplateType, options?: { force?: boolean }) => {
      const session = getAuthSession();
      if (!session) {
        toast.error("Session not found.");
        router.replace("/signin");
        return;
      }

      setIsLoadingTemplate(true);
      setPreviewError(null);
      try {
        const result = await fetchGlobalTemplate(session.accessToken, type);
        const html = result?.htmlContent?.trim() ?? "";
        const isConfigured = Boolean(html);

        setConfiguredByType((prev) => ({ ...prev, [type]: isConfigured }));
        setSavedContentByType((prev) => ({ ...prev, [type]: html }));
        setLoadedFromApiByType((prev) => ({ ...prev, [type]: true }));

        const wasLoaded = loadedFromApiRef.current[type];
        loadedFromApiRef.current = { ...loadedFromApiRef.current, [type]: true };

        if (options?.force || !wasLoaded) {
          setEditorContentByType((prev) => ({ ...prev, [type]: html }));
          setSelectedFile(null);
          setUploadError(null);
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Unable to load template."
        );
      } finally {
        setIsLoadingTemplate(false);
      }
    },
    [router]
  );

  useEffect(() => {
    const init = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace("/signin");
        return;
      }
      if (session.user.role !== "superadmin") {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }

      setReady(true);
      await loadTemplate(DEFAULT_TEMPLATE_TYPE, { force: true });
    };

    void init();
  }, [loadTemplate, router]);

  const handleSwitchType = async (type: GlobalTemplateType) => {
    if (type === selectedType) return;
    setSelectedType(type);
    setSelectedFile(null);
    setUploadError(null);
    setPreviewError(null);

    if (loadedFromApiByType[type]) return;
    await loadTemplate(type);
  };

  const handleEditorChange = (value?: string) => {
    setEditorContentByType((prev) => ({
      ...prev,
      [selectedType]: value ?? "",
    }));
    setPreviewError(null);
  };

  const applyUploadedFile = async (file: File) => {
    const isHtmlFile =
      /\.html?$/i.test(file.name) || file.type === "text/html";
    if (!isHtmlFile) {
      setUploadError("Only HTML files are allowed.");
      toast.error("Only HTML files are allowed.");
      return;
    }

    if (file.size > MAX_TEMPLATE_SIZE_BYTES) {
      setUploadError("Template file size cannot exceed 100 KB.");
      toast.error("Template file size cannot exceed 100 KB.");
      return;
    }

    try {
      const html = await file.text();
      if (!html.trim()) {
        setUploadError("Template file cannot be empty.");
        toast.error("Template file cannot be empty.");
        return;
      }

      setUploadError(null);
      setSelectedFile({ name: file.name, size: file.size });
      setEditorContentByType((prev) => ({
        ...prev,
        [selectedType]: html,
      }));
      setPreviewKey((k) => k + 1);
      setAddTemplateOpen(false);
      toast.success("Template loaded into the editor.");
    } catch {
      setUploadError("Unable to read template file.");
      toast.error("Unable to read template file.");
    }
  };

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    multiple: false,
    maxSize: MAX_TEMPLATE_SIZE_BYTES,
    accept: {
      "text/html": [".html", ".htm"],
      "application/xhtml+xml": [".html", ".htm"],
    },
    onDrop: (acceptedFiles) => {
      const file = acceptedFiles[0];
      if (file) void applyUploadedFile(file);
    },
    onDropRejected: (rejections) => {
      const firstError = rejections[0]?.errors[0];
      if (!firstError) return;

      if (firstError.code === "file-too-large") {
        setUploadError("Template file size cannot exceed 100 KB.");
        toast.error("Template file size cannot exceed 100 KB.");
        return;
      }

      setUploadError("Only HTML files are allowed.");
      toast.error("Only HTML files are allowed.");
    },
  });

  const performSave = async () => {
    const session = getAuthSession();
    if (!session) {
      toast.error("Session not found.");
      return;
    }

    const content = normalizeHtml(currentEditorContent);
    if (!content) {
      toast.error("Template cannot be empty.");
      return;
    }

    if (new Blob([content]).size > MAX_TEMPLATE_SIZE_BYTES) {
      toast.error("Template file size cannot exceed 100 KB.");
      return;
    }

    setIsSaving(true);
    try {
      await uploadGlobalTemplate(
        session.accessToken,
        selectedType,
        content
      );
      setSavedContentByType((prev) => ({
        ...prev,
        [selectedType]: content,
      }));
      setConfiguredByType((prev) => ({
        ...prev,
        [selectedType]: true,
      }));
      setSelectedFile(null);
      setUploadError(null);
      toast.success(SUCCESS_MESSAGE);
      await loadTemplate(selectedType, { force: true });
      setPreviewKey((k) => k + 1);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to save template."
      );
    } finally {
      setIsSaving(false);
      setConfirmSaveOpen(false);
    }
  };

  const handleSaveClick = () => {
    const content = normalizeHtml(currentEditorContent);
    if (!content) {
      toast.error("Template cannot be empty.");
      return;
    }

    if (
      configuredByType[selectedType] ||
      normalizeHtml(currentSavedContent)
    ) {
      setConfirmSaveOpen(true);
      return;
    }

    void performSave();
  };

  const handleRefreshClick = () => {
    if (hasUnsavedChanges) {
      setConfirmRefreshOpen(true);
      return;
    }
    void loadTemplate(selectedType, { force: true });
  };

  const handleResetChanges = () => {
    if (!hasUnsavedChanges) return;
    if (normalizeHtml(currentSavedContent)) {
      setConfirmResetOpen(true);
      return;
    }
    setEditorContentByType((prev) => ({
      ...prev,
      [selectedType]: currentSavedContent,
    }));
    setSelectedFile(null);
    setUploadError(null);
  };

  const handleFormatHtml = async () => {
    const editor = monacoRef.current;
    if (!editor) {
      toast.error("Editor is not ready yet.");
      return;
    }
    try {
      await editor
        .getAction("editor.action.formatDocument")
        ?.run();
      toast.success("HTML formatted.");
    } catch {
      toast.error("Unable to format HTML.");
    }
  };

  const bumpPreview = () => {
    setPreviewKey((k) => k + 1);
    setPreviewError(null);
  };

  if (!ready) {
    return <AppLoader message="Loading print configuration..." />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Print Configuration
          </h1>
          <p className="max-w-2xl text-sm text-gray-600 dark:text-gray-400">
            Manage global KOT and BILL HTML templates used as fallback
            templates for all restaurants.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleRefreshClick}
            disabled={isLoadingTemplate || isSaving}
            aria-label="Refresh template from server"
          >
            Refresh Template
          </Button>
          <Button
            type="button"
            onClick={handleSaveClick}
            disabled={isLoadingTemplate || isSaving}
            aria-label="Save or upload template"
          >
            {isSaving ? "Saving…" : "Save / Upload Template"}
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="inline-flex w-full max-w-md rounded-2xl border border-gray-200 bg-gray-50 p-1 dark:border-gray-700 dark:bg-gray-900/60"
          role="tablist"
          aria-label="Template type"
        >
          {TEMPLATE_TYPE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={selectedType === option.value}
              onClick={() => void handleSwitchType(option.value)}
              disabled={isLoadingTemplate && selectedType === option.value}
              className={`flex-1 rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
                selectedType === option.value
                  ? "bg-white text-gray-900 shadow-sm dark:bg-gray-800 dark:text-white"
                  : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        <span
          className={`inline-flex w-fit rounded-full px-3 py-1 text-xs font-medium ${
            hasUnsavedChanges
              ? "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
              : configuredByType[selectedType]
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300"
          }`}
          aria-live="polite"
        >
          {hasUnsavedChanges ? "Unsaved changes" : configuredByType[selectedType] ? "Saved" : "Not configured"}
        </span>
      </div>

      <div className="grid gap-5 lg:grid-cols-[2fr_3fr] lg:items-stretch">
        <div className="flex min-h-[min(640px,78vh)] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-white/3">
          <div className="min-h-0 flex-1">
            {isLoadingTemplate ? (
              <div className="h-full p-5 sm:p-6">
                <PanelSkeleton lines={6} />
              </div>
            ) : (
              <div className="h-[min(560px,72vh)] overflow-hidden">
                <MonacoEditor
                  height="560px"
                  language="html"
                  theme={themeName}
                  value={currentEditorContent}
                  onChange={handleEditorChange}
                  onMount={(editor) => {
                    monacoRef.current = editor;
                  }}
                  options={{
                    automaticLayout: true,
                    fontFamily:
                      "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                    fontSize: 13,
                    lineNumbers: "on",
                    folding: true,
                    minimap: { enabled: false },
                    scrollBeyondLastLine: false,
                    smoothScrolling: true,
                    wordWrap: "on",
                    formatOnPaste: true,
                    tabSize: 2,
                    insertSpaces: true,
                  }}
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2 border-t border-gray-200 p-4 dark:border-gray-800">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setUploadError(null);
                setAddTemplateOpen(true);
              }}
            >
              Add Template
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleResetChanges}
              disabled={!hasUnsavedChanges}
            >
              Reset Changes
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleFormatHtml()}
            >
              Format HTML
            </Button>
          </div>
        </div>

        <div className="flex min-h-[min(640px,78vh)] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-white/3">
          <div className="min-h-0 flex-1 overflow-auto bg-[#f4f1ea] dark:bg-gray-950">
            {previewError ? (
              <div
                className="mx-4 mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-300"
                role="alert"
              >
                {previewError}
              </div>
            ) : null}

            <div className="flex min-h-[min(560px,72vh)] justify-center p-6">
              {isLoadingTemplate ? (
                <div className="w-full max-w-[80mm]">
                  <PanelSkeleton lines={8} />
                </div>
              ) : showEmptyPlaceholder ? (
                <div className="flex min-h-[320px] w-full max-w-[80mm] flex-col items-center justify-center rounded-lg border border-dashed border-gray-300 bg-white/90 px-6 py-10 text-center shadow-sm dark:border-gray-700 dark:bg-gray-900/80">
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    {EMPTY_PREVIEW_MESSAGE}
                  </p>
                  <p className="mt-2 text-xs text-gray-500 dark:text-gray-500">
                    Add or paste HTML, then save to configure this template.
                  </p>
                </div>
              ) : (
                <div className="w-full max-w-[80mm] shrink-0 rounded-sm bg-white shadow-lg ring-1 ring-gray-200/80 dark:ring-gray-700">
                  <iframe
                    key={`${selectedType}-${previewKey}`}
                    title={`${selectedType} live preview`}
                    srcDoc={
                      previewHtml ||
                      "<!DOCTYPE html><html><body></body></html>"
                    }
                    sandbox=""
                    className="min-h-[min(520px,70vh)] w-full bg-white"
                    onLoad={() => setPreviewError(null)}
                    onError={() =>
                      setPreviewError(
                        "Unable to render this HTML in preview."
                      )
                    }
                  />
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-gray-200 p-4 dark:border-gray-800">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={bumpPreview}
              aria-label="Refresh preview"
            >
              Refresh preview
            </Button>
          </div>
        </div>
      </div>

      <Modal
        isOpen={addTemplateOpen}
        onClose={() => {
          setAddTemplateOpen(false);
          setUploadError(null);
        }}
        className="m-4 max-w-lg p-5 sm:p-6"
      >
        <div className="space-y-4">
          <div>
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              Add template
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Drag and drop an HTML file or browse. Maximum size: 100 KB.
            </p>
          </div>

          <div
            {...getRootProps()}
            className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 transition ${
              isDragActive
                ? "border-brand-500 bg-brand-50/70 dark:bg-brand-500/10"
                : "border-gray-300 bg-gray-50/70 dark:border-gray-700 dark:bg-gray-900/40"
            }`}
          >
            <input
              {...getInputProps()}
              aria-label="Upload HTML template file"
            />
            <div className="flex flex-col items-center gap-3 text-center">
              <p className="text-sm font-medium text-gray-800 dark:text-white/90">
                {isDragActive
                  ? "Drop the HTML file here"
                  : "Drag and drop an HTML file here"}
              </p>
              <span
                className="inline-flex"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
              >
                <Button type="button" variant="outline" size="sm" onClick={open}>
                  Browse file
                </Button>
              </span>
            </div>
          </div>

          {selectedFile ? (
            <p className="text-sm text-gray-700 dark:text-gray-300">
              <span className="font-medium">{selectedFile.name}</span>
              <span className="text-gray-500 dark:text-gray-400">
                {" "}
                · {formatFileSize(selectedFile.size)}
              </span>
            </p>
          ) : null}

          {uploadError ? (
            <p className="text-sm text-red-600 dark:text-red-400" role="alert">
              {uploadError}
            </p>
          ) : null}

          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setAddTemplateOpen(false);
                setUploadError(null);
              }}
            >
              Close
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={confirmSaveOpen}
        onClose={() => setConfirmSaveOpen(false)}
        className="max-w-md p-5 sm:p-6 m-4"
      >
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Replace global template?
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            This will replace the existing global {selectedType} template for
            all restaurants that use the fallback. Continue?
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmSaveOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void performSave()}
              disabled={isSaving}
            >
              {isSaving ? "Saving…" : "Replace template"}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={confirmRefreshOpen}
        onClose={() => setConfirmRefreshOpen(false)}
        className="max-w-md p-5 sm:p-6 m-4"
      >
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Discard unsaved changes?
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Refreshing will reload the template from the server and discard
            your current edits.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmRefreshOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => {
                setConfirmRefreshOpen(false);
                void loadTemplate(selectedType, { force: true });
              }}
            >
              Refresh
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        className="max-w-md p-5 sm:p-6 m-4"
      >
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Reset editor changes?
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            This will restore the editor to the last loaded or saved version.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmResetOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => {
                setEditorContentByType((prev) => ({
                  ...prev,
                  [selectedType]: currentSavedContent,
                }));
                setSelectedFile(null);
                setUploadError(null);
                setConfirmResetOpen(false);
              }}
            >
              Reset
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
