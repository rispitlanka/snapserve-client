"use client";

import AppLoader from "@/components/common/AppLoader";
import Button from "@/components/ui/button/Button";
import { useTheme } from "@/context/ThemeContext";
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from "@/lib/auth";
import { getTemplate, saveTemplate } from "@/lib/printing/admin-template-api";
import type { PrintTemplateType } from "@/lib/printing/types";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDropzone } from "react-dropzone";
import toast from "react-hot-toast";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), { ssr: false });

const TEMPLATE_TYPES: Array<{ label: string; value: PrintTemplateType }> = [
  { label: "Bill Template", value: "BILL" },
  { label: "KOT Template", value: "KOT" },
];

const MAX_TEMPLATE_SIZE_BYTES = 100 * 1024;

const buildEmptyPreview = (type: PrintTemplateType) => `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      :root { color-scheme: light; }
      html, body { margin: 0; min-height: 100%; }
      body {
        display: grid;
        place-items: center;
        min-height: 100vh;
        padding: 24px;
        font-family: ui-sans-serif, system-ui, sans-serif;
        background: linear-gradient(180deg, #f8fafc, #eef2ff);
        color: #334155;
      }
      .card {
        max-width: 360px;
        border: 1px dashed #cbd5e1;
        border-radius: 20px;
        background: rgba(255, 255, 255, 0.92);
        padding: 28px;
        text-align: center;
        box-shadow: 0 18px 40px rgba(15, 23, 42, 0.08);
      }
      .label {
        display: inline-flex;
        margin-bottom: 12px;
        border-radius: 9999px;
        background: #e2e8f0;
        padding: 6px 12px;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: #0f172a;
      }
      h1 { margin: 0 0 8px; font-size: 20px; color: #0f172a; }
      p { margin: 0; line-height: 1.6; font-size: 13px; color: #475569; }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="label">${type}</div>
      <h1>Template preview</h1>
      <p>Load or upload a global ${type} HTML template to render a live preview here.</p>
    </div>
  </body>
</html>`;

const normalizeHtml = (value: string): string => value.trim();

export default function PrintConfigClient() {
  const router = useRouter();
  const { theme } = useTheme();

  const [ready, setReady] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedType, setSelectedType] = useState<PrintTemplateType>("BILL");
  const [editorContentByType, setEditorContentByType] = useState<Record<PrintTemplateType, string>>({ BILL: "", KOT: "" });
  const [originalContentByType, setOriginalContentByType] = useState<Record<PrintTemplateType, string>>({ BILL: "", KOT: "" });
  const [loadedByType, setLoadedByType] = useState<Record<PrintTemplateType, boolean>>({ BILL: false, KOT: false });
  const loadedByTypeRef = useRef(loadedByType);

  const currentEditorContent = editorContentByType[selectedType];
  const currentOriginalContent = originalContentByType[selectedType];
  const hasUnsavedChanges = normalizeHtml(currentEditorContent) !== normalizeHtml(currentOriginalContent);

  const previewSrcDoc = useMemo(() => {
    const trimmed = currentEditorContent.trim();
    return trimmed ? currentEditorContent : buildEmptyPreview(selectedType);
  }, [currentEditorContent, selectedType]);

  const themeName = theme === "dark" ? "vs-dark" : "vs";

  useEffect(() => {
    loadedByTypeRef.current = loadedByType;
  }, [loadedByType]);

  const loadTemplateForType = useCallback(async (type: PrintTemplateType, options?: { force?: boolean }) => {
    const session = getAuthSession();
    if (!session) {
      toast.error("Session not found.");
      router.replace("/signin");
      return;
    }

    setIsLoading(true);
    try {
      const templateHtml = await getTemplate(session.accessToken, type);
      const normalized = templateHtml.trim();
      setOriginalContentByType((prev) => ({ ...prev, [type]: normalized }));
      setLoadedByType((prev) => ({ ...prev, [type]: true }));

      setEditorContentByType((prev) => {
        if (!options?.force && loadedByTypeRef.current[type]) {
          return prev;
        }

        return { ...prev, [type]: normalized };
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to load template.");
    } finally {
      setIsLoading(false);
    }
  }, [router]);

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
      await loadTemplateForType("BILL", { force: true });
    };

    void init();
  }, [loadTemplateForType, router]);

  const handleSwitchType = async (type: PrintTemplateType) => {
    setSelectedType(type);

    if (loadedByType[type]) {
      return;
    }

    await loadTemplateForType(type);
  };

  const handleEditorChange = (value?: string) => {
    setEditorContentByType((prev) => ({ ...prev, [selectedType]: value ?? "" }));
  };

  const handleFileUpload = async (file: File | null) => {
    if (!file) return;

    const isHtmlFile = /\.html?$/i.test(file.name) || file.type === "text/html";
    if (!isHtmlFile) {
      toast.error("Only HTML files are allowed.");
      return;
    }

    if (file.size > MAX_TEMPLATE_SIZE_BYTES) {
      toast.error("Template file size cannot exceed 100KB.");
      return;
    }

    try {
      const html = await file.text();
      if (!html.trim()) {
        toast.error("Template file cannot be empty.");
        return;
      }

      setEditorContentByType((prev) => ({ ...prev, [selectedType]: html }));
      setLoadedByType((prev) => ({ ...prev, [selectedType]: true }));
      toast.success("Template loaded into the editor.");
    } catch {
      toast.error("Unable to read template file.");
    }
  };

  const handleSave = async () => {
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

    const blob = new Blob([content], { type: "text/html" });
    if (blob.size > MAX_TEMPLATE_SIZE_BYTES) {
      toast.error("Template file size cannot exceed 100KB.");
      return;
    }

    setIsSaving(true);
    try {
      const templateFile = new File([blob], `${selectedType.toLowerCase()}-template.html`, { type: "text/html" });
      await saveTemplate(session.accessToken, selectedType, templateFile);
      setOriginalContentByType((prev) => ({ ...prev, [selectedType]: content }));
      setLoadedByType((prev) => ({ ...prev, [selectedType]: true }));
      toast.success(`${selectedType} template saved successfully.`);
      await loadTemplateForType(selectedType, { force: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to save template.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    await loadTemplateForType(selectedType, { force: true });
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    multiple: false,
    maxSize: MAX_TEMPLATE_SIZE_BYTES,
    accept: {
      "text/html": [".html", ".htm"],
      "application/xhtml+xml": [".html", ".htm"],
    },
    onDrop: (acceptedFiles) => {
      void handleFileUpload(acceptedFiles[0] ?? null);
    },
    onDropRejected: (rejections) => {
      const firstError = rejections[0]?.errors[0];
      if (!firstError) return;

      if (firstError.code === "file-too-large") {
        toast.error("Template file size cannot exceed 100KB.");
        return;
      }

      toast.error("Only HTML files are allowed.");
    },
  });

  if (!ready || isLoading) return <AppLoader message="Loading print config..." />;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex rounded-2xl border border-gray-200 bg-gray-50 p-1 dark:border-gray-700 dark:bg-gray-900/60">
          {TEMPLATE_TYPES.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => void handleSwitchType(option.value)}
              className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
                selectedType === option.value
                  ? "bg-white text-gray-900 shadow-sm dark:bg-gray-800 dark:text-white"
                  : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs font-medium">
          <span
            className={`inline-flex rounded-full px-3 py-1 ${
              hasUnsavedChanges
                ? "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
                : "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
            }`}
          >
            {hasUnsavedChanges ? "Unsaved changes" : "Saved"}
          </span>
        </div>
      </div>

      <section className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <div className="rounded-3xl border border-gray-200 bg-white p-5 shadow-theme-sm dark:border-gray-800 dark:bg-white/3 sm:p-6">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white/95">Template Editor</h2>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{selectedType} HTML template.</p>
              </div>
              <div className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                {selectedType}
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-800">
              <MonacoEditor
                height="600px"
                language="html"
                theme={themeName}
                value={currentEditorContent}
                onChange={handleEditorChange}
                options={{
                  automaticLayout: true,
                  fontSize: 13,
                  fontLigatures: true,
                  lineNumbers: "on",
                  folding: true,
                  minimap: { enabled: false },
                  scrollBeyondLastLine: false,
                  smoothScrolling: true,
                  wordWrap: "on",
                  formatOnPaste: true,
                  formatOnType: true,
                  tabSize: 2,
                  insertSpaces: true,
                  bracketPairColorization: { enabled: true },
                }}
              />
            </div>
          </div>

          <div className="rounded-3xl border border-gray-200 bg-white p-5 shadow-theme-sm dark:border-gray-800 dark:bg-white/3 sm:p-6">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white/95">Upload HTML Template</h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Drop a .html file here or choose one to replace the editor content.</p>

            <div
              {...getRootProps()}
              className={`mt-4 rounded-2xl border-2 border-dashed p-5 transition ${
                isDragActive
                  ? "border-brand-500 bg-brand-50/70 dark:bg-brand-500/10"
                  : "border-gray-300 bg-gray-50/70 dark:border-gray-700 dark:bg-gray-900/40"
              }`}
            >
              <input {...getInputProps()} />
              <div className="flex flex-col gap-2 text-center">
                <p className="text-sm font-medium text-gray-800 dark:text-white/90">
                  {isDragActive ? "Drop the HTML file here" : "Drag and drop an HTML file here"}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400">Only HTML files are allowed. Maximum size: 100KB.</p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <Button type="button" onClick={handleSave} disabled={isSaving}>
                {isSaving ? "Saving..." : "Save Template"}
              </Button>
              <Button type="button" variant="outline" onClick={() => void handleReset()} disabled={!loadedByType[selectedType]}>
                Reset
              </Button>
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-gray-200 bg-white p-5 shadow-theme-sm dark:border-gray-800 dark:bg-white/3 sm:p-6">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white/95">Live Preview</h2>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-950">
            <iframe
              title={`${selectedType} live preview`}
              srcDoc={previewSrcDoc}
              sandbox=""
              className="h-192.5 w-full bg-white"
            />
          </div>
        </div>
      </section>
    </div>
  );
}