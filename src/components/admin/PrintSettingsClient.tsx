"use client";

import AppLoader from "@/components/common/AppLoader";
import Label from "@/components/form/Label";
import Input from "@/components/form/input/InputField";
import TextArea from "@/components/form/input/TextArea";
import Button from "@/components/ui/button/Button";
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from "@/lib/auth";
import { getPrintSettings, uploadPrintTemplate } from "@/lib/printing/api";
import { DEFAULT_PRINT_SETTINGS, SAMPLE_RECEIPT_DATA } from "@/lib/printing/defaults";
import { generateReceiptHtml } from "@/lib/printing/receipt-generator";
import { PRINT_SETTINGS_STORAGE_KEY } from "@/lib/printing/storage";
import type { PrintTemplateType, RestaurantPrintSettings } from "@/lib/printing/types";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useDropzone } from "react-dropzone";
import toast from "react-hot-toast";

export default function PrintSettingsClient() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState<RestaurantPrintSettings>(DEFAULT_PRINT_SETTINGS);
  const [selectedTemplateType, setSelectedTemplateType] = useState<PrintTemplateType>("BILL");

  useEffect(() => {
    const init = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace("/signin");
        return;
      }
      if (session.user.role !== "admin") {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }

      setReady(true);
      setLoading(true);
      try {
        // Restore settings from localStorage first (for logo URL, sizes, etc.)
        const storedRaw = localStorage.getItem(PRINT_SETTINGS_STORAGE_KEY);
        const storedSettings: Partial<RestaurantPrintSettings> = storedRaw
          ? (JSON.parse(storedRaw) as Partial<RestaurantPrintSettings>)
          : {};

        // Fetch any server-side fallback settings (GET /settings/printing)
        const data = await getPrintSettings(session.accessToken, session.user.restaurantId).catch(() => null);

        setSettings({
          ...DEFAULT_PRINT_SETTINGS,
          ...(data ?? {}),
          ...storedSettings,
          restaurantId: storedSettings.restaurantId || data?.restaurantId || session.user.restaurantId || "",
        });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to load print settings.");
      } finally {
        setLoading(false);
      }
    };

    void init();
  }, [router]);

  const receiptPreviewHtml = useMemo(
    () => generateReceiptHtml(settings.receipt, SAMPLE_RECEIPT_DATA),
    [settings.receipt]
  );

  const onLogoDrop = (acceptedFiles: File[]) => {
    void handleLogoUpload(acceptedFiles[0] ?? null);
  };

  const { getRootProps: getLogoRootProps, getInputProps: getLogoInputProps, isDragActive: isLogoDragActive } =
    useDropzone({
      onDrop: onLogoDrop,
      accept: {
        "image/png": [],
        "image/jpeg": [],
        "image/webp": [],
        "image/svg+xml": [],
      },
      multiple: false,
    });

  const kotPreviewHtml = useMemo(() => {
    const data = SAMPLE_RECEIPT_DATA;
    const paperSize = settings.general.defaultPaperSize;
    const previewWidth = paperSize === "58mm" ? "220px" : "300px";
    const rows = data.items
      .map((item) => `<tr><td>${item.name}</td><td class="right">${item.quantity}</td><td class="right">--:--</td></tr>`)
      .join("");
    const maybe = (enabled: boolean, html: string) => (enabled ? html : "");

    return `
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>KOT Preview</title>
    <style>
      @page { size: ${paperSize} auto; margin: 0; }
      html, body { width: ${paperSize}; margin: 0; padding: 0; }
      body {
        background: #f4f4f5;
        font-family: "Courier New", monospace;
        font-size: 12px;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .kot { width: ${previewWidth}; margin: 0 auto; background: #fff; border: 1px solid #ddd; padding: 12px; }
      .center { text-align: center; }
      .right { text-align: right; }
      .line { border-bottom: 1px dashed #111; margin: 8px 0; }
      .muted { color: #52525b; font-size: 11px; }
      table { width: 100%; border-collapse: collapse; }
      td, th { padding: 4px 0; }
      @media print {
        html, body { width: ${paperSize}; margin: 0; padding: 0; background: #fff; }
        body { background: #fff; }
        .kot { border: none; width: 100%; padding: 0; }
      }
    </style>
  </head>
  <body>
    <div class="kot">
      <div class="center">
        <div><strong>NEW ORDER</strong></div>
        ${maybe(settings.kot.includeOrderNotes, `<div class="muted">Order notes enabled</div>`)}
      </div>
      <div class="line"></div>
      ${maybe(settings.kot.groupItemsByCategory, `<div class="muted">Grouped by category</div>`)}
      <table>
        <thead><tr><th>Item</th><th class="right">Qty</th><th class="right">Time</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      ${maybe(settings.kot.includeModifierDetails, `<div class="line"></div><div class="muted">Modifier details enabled</div>`)}
      <div class="line"></div>
      <div class="muted">Copies: ${settings.kot.duplicateCopies}</div>
    </div>
  </body>
</html>
`;
  }, [settings.general.defaultPaperSize, settings.kot]);

  const templatePreviewHtml = selectedTemplateType === "BILL" ? receiptPreviewHtml : kotPreviewHtml;

  const onSave = async () => {
    const session = getAuthSession();
    if (!session) {
      toast.error("Session not found.");
      return;
    }

    setSaving(true);
    try {
      // Persist settings locally (logo URL, sizes, header/footer text, etc.)
      localStorage.setItem(PRINT_SETTINGS_STORAGE_KEY, JSON.stringify(settings));

      // Upload BILL template to backend
      const billHtml = receiptPreviewHtml;
      const billBlob = new Blob([billHtml], { type: "text/html" });
      const billFile = new File([billBlob], "bill-template.html", { type: "text/html" });
      await uploadPrintTemplate(session.accessToken, "BILL", billFile);

      // Upload KOT template to backend
      const kotHtml = kotPreviewHtml;
      const kotBlob = new Blob([kotHtml], { type: "text/html" });
      const kotFile = new File([kotBlob], "kot-template.html", { type: "text/html" });
      await uploadPrintTemplate(session.accessToken, "KOT", kotFile);

      toast.success("Print templates saved successfully.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save print templates.");
    } finally {
      setSaving(false);
    }
  };

  const printPreview = () => {
    const popup = window.open("", "_blank");
    if (!popup) return;
    popup.document.write(templatePreviewHtml);
    popup.document.close();
    popup.focus();
    popup.print();
  };

  const handleLogoUpload = async (file: File | null) => {
    if (!file) return;
    const isImage = file.type.startsWith("image/");
    if (!isImage) {
      toast.error("Please choose an image file for logo.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (!result) {
        toast.error("Failed to read logo file.");
        return;
      }
      setSettings((prev) => ({ ...prev, receipt: { ...prev.receipt, logoUrl: result } }));
      toast.success("Logo selected for print template.");
    };
    reader.onerror = () => toast.error("Failed to read logo file.");
    reader.readAsDataURL(file);
  };

  if (!ready || loading) return <AppLoader message="Loading print settings..." />;

  return (
    <div className="relative overflow-hidden rounded-3xl border border-brand-100 bg-linear-to-br from-white via-gray-50 to-brand-50/40 p-5 shadow-theme-xl sm:p-6 dark:border-gray-800 dark:from-gray-900 dark:via-gray-900 dark:to-brand-950/20 dark:bg-gray-900/60">
      <div className="pointer-events-none absolute right-0 top-0 h-36 w-36 rounded-full bg-brand-500/10 blur-3xl" />
      <div className="pointer-events-none absolute -left-10 bottom-0 h-40 w-40 rounded-full bg-blue-light-500/10 blur-3xl" />

      <div className="relative">
        <h1 className="mt-3 text-2xl font-semibold text-gray-900 dark:text-white/95">Printing Configuration</h1>
      </div>

      <div className="relative mt-6 space-y-5">
        <section className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-gray-200 bg-white/90 p-4 shadow-theme-sm backdrop-blur dark:border-gray-800 dark:bg-gray-900/60">
            <div>
              <Label>Template Type</Label>
              <select
                value={selectedTemplateType}
                onChange={(e) => setSelectedTemplateType(e.target.value as PrintTemplateType)}
                className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-none focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
              >
                <option value="BILL">BILL Template</option>
                <option value="KOT">KOT Template</option>
              </select>
            </div>

            {selectedTemplateType === "BILL" ? (
              <div className="space-y-4">
                <div>
                    <Label>Restaurant Logo</Label>
                    <div
                      {...getLogoRootProps()}
                      className={`rounded-2xl border border-dashed px-2 py-2 transition ${
                        isLogoDragActive
                          ? "border-brand-400 bg-brand-50/70 dark:bg-brand-500/10"
                          : "border-gray-300 bg-gray-50/80 dark:border-gray-700 dark:bg-gray-900/40"
                      }`}
                    >
                      <input {...getLogoInputProps()} />
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-gray-200 bg-white shadow-theme-xs dark:border-gray-700 dark:bg-gray-900">
                          {settings.receipt.logoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={settings.receipt.logoUrl}
                              alt="Restaurant logo preview"
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <span className="text-sm font-semibold text-gray-400 dark:text-gray-500">Logo</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-gray-800 dark:text-white/90">
                            {isLogoDragActive ? "Drop the logo image here" : "Drag and drop a logo image here, or click to browse"}
                          </p>
                          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                            PNG, JPG, WebP, or SVG. The selected image will be embedded as the receipt logo.
                          </p>
                          <p className="mt-2 break-all text-xs text-brand-600 dark:text-brand-300">
                            {settings.receipt.logoUrl ? "Logo selected" : "No logo selected"}
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className="mt-2">
                      <p className="mb-1 text-xs text-gray-500 dark:text-gray-400">Or enter image URL</p>
                      <Input
                        type="url"
                        placeholder="https://example.com/logo.png"
                        value={settings.receipt.logoUrl?.startsWith("data:") ? "" : (settings.receipt.logoUrl ?? "")}
                        onChange={(e) =>
                          setSettings((prev) => ({ ...prev, receipt: { ...prev.receipt, logoUrl: e.target.value } }))
                        }
                      />
                    </div>
                  </div>
                
                <div>
                  <Label>Logo Size</Label>
                  <div className="flex items-center gap-4 mt-1">
                    <input
                      type="range"
                      min="20"
                      max="150"
                      value={settings.receipt.logoSize || 56}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          receipt: { ...prev.receipt, logoSize: parseInt(e.target.value, 10) },
                        }))
                      }
                      className="w-full accent-brand-500"
                    />
                    <span className="min-w-12 text-right text-sm font-medium text-gray-700 dark:text-gray-300">
                      {settings.receipt.logoSize || 56}px
                    </span>
                  </div>
                </div>
                <div>
                  <Label>Bill Header Text</Label>
                  <TextArea
                    value={settings.receipt.headerText}
                    onChange={(value) =>
                      setSettings((prev) => ({ ...prev, receipt: { ...prev.receipt, headerText: value } }))
                    }
                  />
                </div>
                <div>
                  <Label>Bill Footer Text</Label>
                  <TextArea
                    value={settings.receipt.footerText}
                    onChange={(value) =>
                      setSettings((prev) => ({ ...prev, receipt: { ...prev.receipt, footerText: value } }))
                    }
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                    <input
                      type="checkbox"
                      checked={settings.receipt.displayOptions.showLogo}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          receipt: {
                            ...prev.receipt,
                            displayOptions: { ...prev.receipt.displayOptions, showLogo: e.target.checked },
                          },
                        }))
                      }
                    />
                    Show Logo
                  </label>
                  <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                    <input
                      type="checkbox"
                      checked={settings.receipt.displayOptions.showStoreInfo}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          receipt: {
                            ...prev.receipt,
                            displayOptions: { ...prev.receipt.displayOptions, showStoreInfo: e.target.checked },
                          },
                        }))
                      }
                    />
                    Show Store Info
                  </label>
                  <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                    <input
                      type="checkbox"
                      checked={settings.receipt.displayOptions.showCustomerInfo}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          receipt: {
                            ...prev.receipt,
                            displayOptions: { ...prev.receipt.displayOptions, showCustomerInfo: e.target.checked },
                          },
                        }))
                      }
                    />
                    Show Customer Info
                  </label>
                  <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                    <input
                      type="checkbox"
                      checked={settings.receipt.displayOptions.showItemDetails}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          receipt: {
                            ...prev.receipt,
                            displayOptions: { ...prev.receipt.displayOptions, showItemDetails: e.target.checked },
                          },
                        }))
                      }
                    />
                    Show Item Details
                  </label>
                  <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                    <input
                      type="checkbox"
                      checked={settings.receipt.displayOptions.showTaxBreakdown}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          receipt: {
                            ...prev.receipt,
                            displayOptions: { ...prev.receipt.displayOptions, showTaxBreakdown: e.target.checked },
                          },
                        }))
                      }
                    />
                    Show Tax Breakdown
                  </label>
                  <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                    <input
                      type="checkbox"
                      checked={settings.receipt.displayOptions.showTimestamp}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          receipt: {
                            ...prev.receipt,
                            displayOptions: { ...prev.receipt.displayOptions, showTimestamp: e.target.checked },
                          },
                        }))
                      }
                    />
                    Show Timestamp
                  </label>
                  <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                    <input
                      type="checkbox"
                      checked={settings.receipt.displayOptions.showCashierName}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          receipt: {
                            ...prev.receipt,
                            displayOptions: { ...prev.receipt.displayOptions, showCashierName: e.target.checked },
                          },
                        }))
                      }
                    />
                    Show Cashier Name
                  </label>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <label className="flex items-center justify-between gap-3 text-sm text-gray-700 dark:text-gray-300">
                  Auto print on create
                  <input
                    type="checkbox"
                    checked={settings.kot.autoPrintOnOrderCreate}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        kot: { ...prev.kot, autoPrintOnOrderCreate: e.target.checked },
                      }))
                    }
                  />
                </label>
                <label className="flex items-center justify-between gap-3 text-sm text-gray-700 dark:text-gray-300">
                  Auto print on update
                  <input
                    type="checkbox"
                    checked={settings.kot.autoPrintOnOrderUpdate}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        kot: { ...prev.kot, autoPrintOnOrderUpdate: e.target.checked },
                      }))
                    }
                  />
                </label>
                <label className="flex items-center justify-between gap-3 text-sm text-gray-700 dark:text-gray-300">
                  Merge same items
                  <input
                    type="checkbox"
                    checked={settings.kot.mergeSameItems}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        kot: { ...prev.kot, mergeSameItems: e.target.checked },
                      }))
                    }
                  />
                </label>
                <label className="flex items-center justify-between gap-3 text-sm text-gray-700 dark:text-gray-300">
                  Include modifier details
                  <input
                    type="checkbox"
                    checked={settings.kot.includeModifierDetails}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        kot: { ...prev.kot, includeModifierDetails: e.target.checked },
                      }))
                    }
                  />
                </label>
                <label className="flex items-center justify-between gap-3 text-sm text-gray-700 dark:text-gray-300">
                  Include order notes
                  <input
                    type="checkbox"
                    checked={settings.kot.includeOrderNotes}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        kot: { ...prev.kot, includeOrderNotes: e.target.checked },
                      }))
                    }
                  />
                </label>
                <label className="flex items-center justify-between gap-3 text-sm text-gray-700 dark:text-gray-300">
                  Group by category
                  <input
                    type="checkbox"
                    checked={settings.kot.groupItemsByCategory}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        kot: { ...prev.kot, groupItemsByCategory: e.target.checked },
                      }))
                    }
                  />
                </label>
                <div>
                  <Label>Duplicate Copies</Label>
                  <Input
                    type="number"
                    min="1"
                    value={settings.kot.duplicateCopies}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        kot: { ...prev.kot, duplicateCopies: Math.max(1, Number(e.target.value)) },
                      }))
                    }
                  />
                </div>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-gray-200 bg-white/90 p-4 shadow-theme-sm backdrop-blur dark:border-gray-800 dark:bg-gray-900/60">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-gray-900 dark:text-white/95">Live Preview</h2>
              <Button size="sm" variant="outline" onClick={printPreview}>
                Print Test
              </Button>
            </div>
            <iframe
              title={`${selectedTemplateType} Preview`}
              srcDoc={templatePreviewHtml}
              className="h-[620px] w-full rounded-lg border"
            />
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-gray-200 bg-white/90 p-4 shadow-theme-sm backdrop-blur dark:border-gray-800 dark:bg-gray-900/60">
            <Label>Default Paper Size</Label>
            <select
              value={settings.general.defaultPaperSize}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  general: { ...prev.general, defaultPaperSize: e.target.value as "58mm" | "80mm" },
                }))
              }
              className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-none focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
            >
              <option value="58mm">58mm</option>
              <option value="80mm">80mm</option>
            </select>
          </div>
          <div className="rounded-2xl border border-gray-200 bg-white/90 p-4 shadow-theme-sm backdrop-blur dark:border-gray-800 dark:bg-gray-900/60">
            <Label>Default Copies</Label>
            <Input
              type="number"
              min="1"
              value={settings.general.defaultCopies}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  general: { ...prev.general, defaultCopies: Math.max(1, Number(e.target.value)) },
                }))
              }
              className="focus:border-brand-300 focus:ring-brand-500/10 dark:focus:border-brand-800"
            />
          </div>
        </section>
      </div>

      <div className="mt-6 flex justify-end">
        <Button size="sm" onClick={onSave} disabled={saving}>
          {saving ? "Saving..." : "Save Print Settings"}
        </Button>
      </div>
    </div>
  );
}
