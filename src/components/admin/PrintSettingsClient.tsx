"use client";

import AppLoader from "@/components/common/AppLoader";
import Label from "@/components/form/Label";
import Input from "@/components/form/input/InputField";
import TextArea from "@/components/form/input/TextArea";
import Button from "@/components/ui/button/Button";
import { getAuthSession, getRestaurantDetails, ROLE_DASHBOARD_ROUTE } from "@/lib/auth";
import { uploadPrintTemplate } from "@/lib/printing/api";
import { DEFAULT_PRINT_SETTINGS, SAMPLE_RECEIPT_DATA } from "@/lib/printing/defaults";
import { getRestaurantTemplate } from "@/lib/printing/restaurant-template-api";
import { cachePrintTemplate, PRINT_SETTINGS_STORAGE_KEY } from "@/lib/printing/storage";
import {
  applyBillTemplateSnippets,
  applyKotTemplateSnippets,
  renderBillTemplatePreview,
  renderKotTemplatePreview,
  validatePrintTemplate,
  type KOTPreviewData
} from "@/lib/printing/template-composer";
import { detectTemplateFields, type RestaurantIdentity, type TemplateFieldDefinition } from "@/lib/printing/template-field-parser";
import type { PrintTemplateType, RestaurantPrintSettings } from "@/lib/printing/types";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useDropzone } from "react-dropzone";
import toast from "react-hot-toast";

type TemplateInputMode = "CODE" | "FILE";

export default function PrintSettingsClient() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState<RestaurantPrintSettings>(DEFAULT_PRINT_SETTINGS);
  const [templateHtmlByType, setTemplateHtmlByType] = useState<Record<PrintTemplateType, string>>({ BILL: "", KOT: "" });
  const [restaurantDetails, setRestaurantDetails] = useState<RestaurantIdentity | null>(null);
  const [templateFieldsByType, setTemplateFieldsByType] = useState<Record<PrintTemplateType, TemplateFieldDefinition[]>>({
    BILL: [],
    KOT: [],
  });
  const [hiddenFieldsByType, setHiddenFieldsByType] = useState<Record<PrintTemplateType, string[]>>({ BILL: [], KOT: [] });
  const [newCustomFieldByType, setNewCustomFieldByType] = useState<Record<PrintTemplateType, string>>({ BILL: "", KOT: "" });
  const [templateInputModeByType, setTemplateInputModeByType] = useState<Record<PrintTemplateType, TemplateInputMode>>({
    BILL: "CODE",
    KOT: "CODE",
  });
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
        // Restore settings from localStorage first (for logo URL, sizes, etc.).
        const storedRaw = localStorage.getItem(PRINT_SETTINGS_STORAGE_KEY);
        const storedSettings: Partial<RestaurantPrintSettings> = storedRaw
          ? (JSON.parse(storedRaw) as Partial<RestaurantPrintSettings>)
          : {};

        const nextGeneralSettings = {
          ...DEFAULT_PRINT_SETTINGS.general,
          ...(storedSettings.general ?? {}),
        };
        const nextReceiptSettings = {
          ...DEFAULT_PRINT_SETTINGS.receipt,
          ...(storedSettings.receipt ?? {}),
          paperSize:
            storedSettings.receipt?.paperSize || nextGeneralSettings.defaultPaperSize || DEFAULT_PRINT_SETTINGS.receipt.paperSize,
        };

        setSettings({
          ...DEFAULT_PRINT_SETTINGS,
          ...storedSettings,
          general: nextGeneralSettings,
          receipt: nextReceiptSettings,
          restaurantId: storedSettings.restaurantId || session.user.restaurantId || "",
        });

        const [restaurant, billTemplate, kotTemplate] = await Promise.all([
          getRestaurantDetails(session.accessToken).catch(() => null),
          getRestaurantTemplate(session.accessToken, "BILL").catch(() => null),
          getRestaurantTemplate(session.accessToken, "KOT").catch(() => null),
        ]);

        const restaurantIdentity: RestaurantIdentity | null = restaurant
          ? {
              id: restaurant.id,
              displayName: restaurant.displayName,
              logoUrl: restaurant.logoUrl,
              addressLine1: restaurant.addressLine1,
              city: restaurant.city,
            }
          : null;
        setRestaurantDetails(restaurantIdentity);

        const nextTemplates: Record<PrintTemplateType, string> = {
          BILL: billTemplate ?? "",
          KOT: kotTemplate ?? "",
        };
        setTemplateHtmlByType(nextTemplates);
        setTemplateFieldsByType({
          BILL: detectTemplateFields(nextTemplates.BILL, "BILL"),
          KOT: detectTemplateFields(nextTemplates.KOT, "KOT"),
        });
        cachePrintTemplate("BILL", nextTemplates.BILL);
        cachePrintTemplate("KOT", nextTemplates.KOT);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to load print settings.");
      } finally {
        setLoading(false);
      }
    };

    void init();
  }, [router]);

  const kotPreviewData = useMemo<KOTPreviewData>(
    () => ({
      orderId: SAMPLE_RECEIPT_DATA.invoiceNumber,
      orderType: SAMPLE_RECEIPT_DATA.orderType,
      tableName: SAMPLE_RECEIPT_DATA.tableName,
      createdAt: SAMPLE_RECEIPT_DATA.createdAt,
      items: SAMPLE_RECEIPT_DATA.items.map((item) => ({
        name: item.name,
        quantity: item.quantity,
        time: "--:--",
      })),
    }),
    []
  );

  const receiptPreviewHtml = useMemo(() => {
    const baseTemplateHtml = templateHtmlByType.BILL;
    if (!baseTemplateHtml.trim()) {
      return [
        "<!doctype html><html><head><meta charset='utf-8'>",
        "<style>body{margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;",
        "font-family:'Courier New',monospace;background:#f9fafb;color:#374151;}",
        ".msg{max-width:320px;text-align:center;padding:28px;border:1.5px dashed #d1d5db;",
        "border-radius:14px;background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.06);}",
        ".msg strong{display:block;font-size:14px;margin-bottom:8px;color:#111827;}",
        ".msg span{font-size:12px;color:#6b7280;line-height:1.6;}</style></head><body>",
        "<div class='msg'>",
        "<strong>\uD83D\uDCCB No BILL template yet</strong>",
        "<span>Paste your base HTML below, configure display options, then click <em>Save Template Changes</em>.</span>",
        "</div></body></html>",
      ].join("");
    }
    // Show only the fetched HTML with sample data injected — no snippet overlay injection
    // so the preview renders a single clean receipt exactly as the template defines it.
    return renderBillTemplatePreview(baseTemplateHtml, settings.receipt, SAMPLE_RECEIPT_DATA);
  }, [settings.receipt, templateHtmlByType.BILL]);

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
    const baseTemplateHtml = templateHtmlByType.KOT;
    if (!baseTemplateHtml.trim()) {
      return [
        "<!doctype html><html><head><meta charset='utf-8'>",
        "<style>body{margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;",
        "font-family:'Courier New',monospace;background:#f9fafb;color:#374151;}",
        ".msg{max-width:320px;text-align:center;padding:28px;border:1.5px dashed #d1d5db;",
        "border-radius:14px;background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.06);}",
        ".msg strong{display:block;font-size:14px;margin-bottom:8px;color:#111827;}",
        ".msg span{font-size:12px;color:#6b7280;line-height:1.6;}</style></head><body>",
        "<div class='msg'>",
        "<strong>\uD83D\uDCCB No KOT template yet</strong>",
        "<span>Paste your base HTML below, configure display options, then click <em>Save Template Changes</em>.</span>",
        "</div></body></html>",
      ].join("");
    }
    // Show only the fetched HTML with sample data injected — no snippet overlay injection
    // so the preview renders a single clean KOT exactly as the template defines it.
    return renderKotTemplatePreview(baseTemplateHtml, settings.kot, kotPreviewData, settings.general.defaultPaperSize);
  }, [kotPreviewData, settings.general.defaultPaperSize, settings.kot, templateHtmlByType.KOT]);

  const templatePreviewHtml = selectedTemplateType === "BILL" ? receiptPreviewHtml : kotPreviewHtml;
  const selectedTemplateInputMode = templateInputModeByType[selectedTemplateType];
  const selectedTemplateFields = templateFieldsByType[selectedTemplateType].filter(
    (field) => !hiddenFieldsByType[selectedTemplateType].includes(field.key)
  );

  const toggleTemplateField = (fieldKey: string) => {
    setHiddenFieldsByType((prev) => {
      const currentHidden = prev[selectedTemplateType];
      const nextHidden = currentHidden.includes(fieldKey)
        ? currentHidden.filter((key) => key !== fieldKey)
        : [...currentHidden, fieldKey];

      return { ...prev, [selectedTemplateType]: nextHidden };
    });
  };

  const getBooleanFieldValue = (fieldKey: string): boolean => {
    switch (fieldKey) {
      case "showLogo":
        return settings.receipt.displayOptions.showLogo;
      case "showStoreInfo":
        return settings.receipt.displayOptions.showStoreInfo;
      case "showCustomerInfo":
        return settings.receipt.displayOptions.showCustomerInfo;
      case "showItemDetails":
        return settings.receipt.displayOptions.showItemDetails;
      case "showTaxBreakdown":
        return settings.receipt.displayOptions.showTaxBreakdown;
      case "showTimestamp":
        return settings.receipt.displayOptions.showTimestamp;
      case "showCashierName":
        return settings.receipt.displayOptions.showCashierName;
      case "showTableDetails":
        return settings.receipt.displayOptions.showTableDetails;
      case "showTokenNumber":
        return settings.receipt.displayOptions.showTokenNumber;
      case "includeBarcode":
        return settings.receipt.displayOptions.includeBarcode;
      case "includeQRCode":
        return settings.receipt.displayOptions.includeQRCode;
      case "autoPrintOnOrderCreate":
        return settings.kot.autoPrintOnOrderCreate;
      case "autoPrintOnOrderUpdate":
        return settings.kot.autoPrintOnOrderUpdate;
      case "mergeSameItems":
        return settings.kot.mergeSameItems;
      case "includeModifierDetails":
        return settings.kot.includeModifierDetails;
      case "includeOrderNotes":
        return settings.kot.includeOrderNotes;
      case "groupItemsByCategory":
        return settings.kot.groupItemsByCategory;
      default:
        return false;
    }
  };

  const setBooleanFieldValue = (fieldKey: string, checked: boolean) => {
    setSettings((prev) => {
      if (
        fieldKey === "showLogo" ||
        fieldKey === "showStoreInfo" ||
        fieldKey === "showCustomerInfo" ||
        fieldKey === "showItemDetails" ||
        fieldKey === "showTaxBreakdown" ||
        fieldKey === "showTimestamp" ||
        fieldKey === "showCashierName" ||
        fieldKey === "showTableDetails" ||
        fieldKey === "showTokenNumber" ||
        fieldKey === "includeBarcode" ||
        fieldKey === "includeQRCode"
      ) {
        return {
          ...prev,
          receipt: {
            ...prev.receipt,
            displayOptions: {
              ...prev.receipt.displayOptions,
              [fieldKey]: checked,
            },
          },
        };
      }

      return {
        ...prev,
        kot: {
          ...prev.kot,
          [fieldKey]: checked,
        },
      };
    });
  };

  const moveTemplateField = (fieldKey: string, direction: -1 | 1) => {
    setTemplateFieldsByType((prev) => {
      const current = [...prev[selectedTemplateType]];
      const index = current.findIndex((field) => field.key === fieldKey);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return prev;
      const next = [...current];
      [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
      return { ...prev, [selectedTemplateType]: next };
    });
  };

  const addCustomTemplateField = () => {
    const rawKey = newCustomFieldByType[selectedTemplateType].trim();
    if (!rawKey) return;

    const key = rawKey.replace(/\s+/g, "").replace(/[^A-Za-z0-9_.-]/g, "");
    if (!key) {
      toast.error("Enter a valid field name.");
      return;
    }

    setTemplateFieldsByType((prev) => {
      const existing = prev[selectedTemplateType];
      if (existing.some((field) => field.key === key)) return prev;
      return {
        ...prev,
        [selectedTemplateType]: [
          ...existing,
          { key, label: key, category: "Custom", kind: "text", source: "mustache" },
        ],
      };
    });

    setNewCustomFieldByType((prev) => ({ ...prev, [selectedTemplateType]: "" }));
  };

  const onSave = async () => {
    const session = getAuthSession();
    if (!session) {
      toast.error("Session not found.");
      return;
    }

    setSaving(true);
    try {
      // Persist settings locally (logo URL, sizes, header/footer text, etc.).
      localStorage.setItem(PRINT_SETTINGS_STORAGE_KEY, JSON.stringify(settings));

      const billBaseTemplate = templateHtmlByType.BILL.trim();
      const kotBaseTemplate = templateHtmlByType.KOT.trim();
      if (!billBaseTemplate || !kotBaseTemplate) {
        throw new Error("Load or paste BILL and KOT templates before saving.");
      }

      if ((settings.receipt.logoUrl ?? "").startsWith("data:")) {
        toast("Logo selected from local file is used for preview only; template upload skips embedded base64 logo to avoid size limits.", {
          icon: "⚠️",
        });
      }

      // Build final templates by applying the configured snippets and embedding settings metadata.
      const billHtml = applyBillTemplateSnippets(billBaseTemplate, settings.receipt, settings.general.defaultPaperSize);
      const kotHtml = applyKotTemplateSnippets(kotBaseTemplate, settings.kot, settings.general.defaultPaperSize);

      // --- Phase 3: Validate before upload ---
      const billValidation = validatePrintTemplate(billHtml, "BILL");
      const kotValidation = validatePrintTemplate(kotHtml, "KOT");

      const allErrors = [
        ...billValidation.errors.map((e) => `BILL: ${e}`),
        ...kotValidation.errors.map((e) => `KOT: ${e}`),
      ];
      if (allErrors.length > 0) {
        throw new Error(allErrors.join(" | "));
      }

      // Log warnings (non-fatal) so the admin can see them in DevTools.
      [...billValidation.warnings.map((w) => `BILL warning: ${w}`), ...kotValidation.warnings.map((w) => `KOT warning: ${w}`)].forEach(
        (w) => console.warn("[PrintSettings]", w)
      );

      // Save both templates through local template storage (API disabled for now).
      const billBlob = new Blob([billHtml], { type: "text/html" });
      const billFile = new File([billBlob], "bill-template.html", { type: "text/html" });
      await uploadPrintTemplate(session.accessToken, "BILL", billFile);

      const kotBlob = new Blob([kotHtml], { type: "text/html" });
      const kotFile = new File([kotBlob], "kot-template.html", { type: "text/html" });
      await uploadPrintTemplate(session.accessToken, "KOT", kotFile);

      // --- Phase 3: Refresh local state and cache with the saved HTML ---
      // The saved HTML (with snippet + metadata embedded) becomes the new base
      // so subsequent saves don't double-apply snippets.
      setTemplateHtmlByType({ BILL: billHtml, KOT: kotHtml });
      cachePrintTemplate("BILL", billHtml);
      cachePrintTemplate("KOT", kotHtml);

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

  const handleTemplateFileUpload = async (file: File | null) => {
    if (!file) return;
    const isHtmlFile = file.type === "text/html" || /\.html?$/i.test(file.name);
    if (!isHtmlFile) {
      toast.error("Please choose an HTML file.");
      return;
    }
    try {
      const html = await file.text();
      if (!html.trim()) {
        toast.error("Selected HTML file is empty.");
        return;
      }
      setTemplateHtmlByType((prev) => ({
        ...prev,
        [selectedTemplateType]: html,
      }));
      toast.success(`${selectedTemplateType} template loaded from file.`);
    } catch {
      toast.error("Failed to read HTML file.");
    }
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
                <div className="rounded-2xl border border-gray-200 bg-gray-50/80 p-4 dark:border-gray-800 dark:bg-gray-950/40">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <Label>Detected Template Fields</Label>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        Parsed from the loaded HTML and mapped to the active restaurant settings.
                      </p>
                    </div>
                    <div className="rounded-full bg-white px-3 py-1 text-[11px] font-medium text-gray-600 shadow-theme-xs dark:bg-gray-900 dark:text-gray-300">
                      {selectedTemplateFields.length} fields
                    </div>
                  </div>

                  <div className="mt-3 flex gap-2">
                    <Input
                      value={newCustomFieldByType[selectedTemplateType]}
                      onChange={(e) =>
                        setNewCustomFieldByType((prev) => ({ ...prev, [selectedTemplateType]: e.target.value }))
                      }
                      placeholder="Add custom field key"
                    />
                    <Button type="button" variant="outline" onClick={addCustomTemplateField}>
                      Add
                    </Button>
                  </div>

                  <div className="mt-3 space-y-2">
                    {selectedTemplateFields.length === 0 ? (
                      <p className="text-sm text-gray-500 dark:text-gray-400">No placeholders found in this template yet.</p>
                    ) : (
                      selectedTemplateFields.map((field) => {
                        const isHidden = hiddenFieldsByType[selectedTemplateType].includes(field.key);
                        const isStaticField = [
                          "logoUrl",
                          "logoSize",
                          "restaurantName",
                          "branchName",
                          "headerText",
                          "footerText",
                          "showLogo",
                          "showStoreInfo",
                          "showCustomerInfo",
                          "showItemDetails",
                          "showTaxBreakdown",
                          "showTimestamp",
                          "showCashierName",
                          "showTableDetails",
                          "showTokenNumber",
                          "includeBarcode",
                          "includeQRCode",
                          "autoPrintOnOrderCreate",
                          "autoPrintOnOrderUpdate",
                          "mergeSameItems",
                          "includeModifierDetails",
                          "includeOrderNotes",
                          "groupItemsByCategory",
                          "duplicateCopies",
                        ].includes(field.key);
                        const previewValue = (() => {
                          switch (field.key) {
                            case "customerName":
                              return SAMPLE_RECEIPT_DATA.customerName;
                            case "tableName":
                              return SAMPLE_RECEIPT_DATA.tableName;
                            case "tokenNumber":
                              return SAMPLE_RECEIPT_DATA.tokenNumber;
                            case "invoiceNumber":
                            case "orderNumber":
                              return SAMPLE_RECEIPT_DATA.invoiceNumber;
                            case "cashierName":
                              return SAMPLE_RECEIPT_DATA.cashierName;
                            case "subtotal":
                              return SAMPLE_RECEIPT_DATA.subtotal.toFixed(2);
                            case "discount":
                              return SAMPLE_RECEIPT_DATA.discount.toFixed(2);
                            case "tax":
                              return SAMPLE_RECEIPT_DATA.tax.toFixed(2);
                            case "total":
                              return SAMPLE_RECEIPT_DATA.total.toFixed(2);
                            case "restaurantName":
                              return restaurantDetails?.displayName ?? settings.restaurantId;
                            case "branchName":
                              return restaurantDetails?.addressLine1 ?? restaurantDetails?.city ?? "";
                            default:
                              return "Dynamic field preview";
                          }
                        })();

                        return (
                          <div
                            key={field.key}
                            className={`rounded-xl border px-3 py-3 ${isHidden ? "border-dashed border-gray-300 bg-white/50 opacity-70 dark:border-gray-700 dark:bg-gray-900/30" : "border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900/60"}`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-sm font-semibold text-gray-900 dark:text-white/95">{field.label}</p>
                                  <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
                                    {field.category}
                                  </span>
                                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                                    {field.source}
                                  </span>
                                </div>
                                <p className="mt-1 break-all text-xs text-gray-500 dark:text-gray-400">{field.key}</p>
                              </div>

                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  className="rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                                  onClick={() => moveTemplateField(field.key, -1)}
                                  aria-label={`Move ${field.label} up`}
                                >
                                  ↑
                                </button>
                                <button
                                  type="button"
                                  className="rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                                  onClick={() => moveTemplateField(field.key, 1)}
                                  aria-label={`Move ${field.label} down`}
                                >
                                  ↓
                                </button>
                                <button
                                  type="button"
                                  className="rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                                  onClick={() => toggleTemplateField(field.key)}
                                >
                                  {isHidden ? "Restore" : "Remove"}
                                </button>
                              </div>
                            </div>

                            {!isHidden && (
                              <div className="mt-3">
                                {isStaticField ? (
                                  field.kind === "boolean" ? (
                                    <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                                      <input
                                        type="checkbox"
                                        checked={getBooleanFieldValue(field.key)}
                                        onChange={(e) => setBooleanFieldValue(field.key, e.target.checked)}
                                      />
                                      <span>{field.label}</span>
                                    </label>
                                  ) : (
                                    <div className="space-y-2">
                                      {field.key === "logoUrl" ? (
                                        <Input
                                          type="url"
                                          value={settings.receipt.logoUrl?.startsWith("data:") ? "" : (settings.receipt.logoUrl ?? "")}
                                          onChange={(e) =>
                                            setSettings((prev) => ({
                                              ...prev,
                                              receipt: { ...prev.receipt, logoUrl: e.target.value },
                                            }))
                                          }
                                        />
                                      ) : field.key === "logoSize" ? (
                                        <Input
                                          type="number"
                                          min="20"
                                          max="150"
                                          value={settings.receipt.logoSize ?? 56}
                                          onChange={(e) =>
                                            setSettings((prev) => ({
                                              ...prev,
                                              receipt: { ...prev.receipt, logoSize: Math.max(20, Number(e.target.value)) },
                                            }))
                                          }
                                        />
                                      ) : field.key === "footerText" ? (
                                        <TextArea
                                          value={settings.receipt.footerText}
                                          onChange={(value) =>
                                            setSettings((prev) => ({ ...prev, receipt: { ...prev.receipt, footerText: value } }))
                                          }
                                        />
                                      ) : field.key === "headerText" ? (
                                        <TextArea
                                          value={settings.receipt.headerText}
                                          onChange={(value) =>
                                            setSettings((prev) => ({ ...prev, receipt: { ...prev.receipt, headerText: value } }))
                                          }
                                        />
                                      ) : field.key === "duplicateCopies" ? (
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
                                      ) : (
                                        <Input value={field.key} disabled />
                                      )}
                                    </div>
                                  )
                                ) : field.kind === "boolean" ? (
                                  <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                                    <input type="checkbox" checked={false} disabled />
                                    <span>Dynamic field preview only</span>
                                  </label>
                                ) : field.kind === "list" ? (
                                  <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:border-gray-700 dark:bg-gray-950/50 dark:text-gray-300">
                                    {field.key === "items" ? "Item rows are rendered from live order data." : "List section detected in template."}
                                  </div>
                                ) : (
                                  <div className="rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:border-gray-700 dark:bg-gray-950/50 dark:text-gray-300">
                                    {previewValue}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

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

            {/* ── Base HTML Template Input ─────────────────────────── */}
            <div className="mt-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>
                  {selectedTemplateType === "BILL" ? "BILL" : "KOT"} Base HTML Template
                </Label>
                {templateHtmlByType[selectedTemplateType].trim() && (
                  <span className="rounded-full bg-green-50 px-2 py-0.5 text-[11px] font-medium text-green-700 dark:bg-green-500/10 dark:text-green-400">
                    ✓ Template loaded
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                The template is loaded from the restaurant template library, then rendered with restaurant settings and sample order data.
              </p>
              <div>
                <Label>Template Source</Label>
                <select
                  value={selectedTemplateInputMode}
                  onChange={(e) =>
                    setTemplateInputModeByType((prev) => ({
                      ...prev,
                      [selectedTemplateType]: e.target.value as TemplateInputMode,
                    }))
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-none focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                >
                  <option value="CODE">Paste/Edit Code</option>
                  <option value="FILE">Upload HTML File</option>
                </select>
              </div>
              {selectedTemplateInputMode === "CODE" ? (
                <textarea
                  id={`base-html-${selectedTemplateType}`}
                  rows={10}
                  spellCheck={false}
                  placeholder={`<!DOCTYPE html>\n<html>\n  <head>\n    <meta charset="utf-8" />\n    <title>${selectedTemplateType} Template</title>\n  </head>\n  <body>\n    <!-- Your base layout here -->\n  </body>\n</html>`}
                  value={templateHtmlByType[selectedTemplateType]}
                  onChange={(e) =>
                    setTemplateHtmlByType((prev) => ({
                      ...prev,
                      [selectedTemplateType]: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-gray-300 bg-gray-50 px-3 py-2.5 font-mono text-xs text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-none focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900/60 dark:text-gray-200 dark:placeholder:text-gray-600"
                />
              ) : (
                <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 px-3 py-3 dark:border-gray-700 dark:bg-gray-900/60">
                  <input
                    type="file"
                    accept=".html,text/html"
                    onChange={(e) => void handleTemplateFileUpload(e.target.files?.[0] ?? null)}
                    className="block w-full text-xs text-gray-700 file:mr-3 file:rounded-md file:border file:border-gray-300 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-gray-700 hover:file:bg-gray-50 dark:text-gray-300 dark:file:border-gray-600 dark:file:bg-gray-800 dark:file:text-gray-200"
                  />
                  <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                    Select an HTML template file to replace the current {selectedTemplateType} base template.
                  </p>
                </div>
              )}
              {templateHtmlByType[selectedTemplateType].trim() && (
                <button
                  type="button"
                  onClick={() =>
                    setTemplateHtmlByType((prev) => ({
                      ...prev,
                      [selectedTemplateType]: "",
                    }))
                  }
                  className="text-xs text-error-500 underline hover:text-error-700 dark:text-error-400"
                >
                  Clear template
                </button>
              )}
            </div>
          </div>


          {/* ── Live Preview Panel ─────────────────────────────────── */}
          <div className="flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white/90 shadow-theme-sm backdrop-blur dark:border-gray-800 dark:bg-gray-900/60">
            {/* Header bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3 dark:border-gray-800">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-500/15 text-[13px]">
                  🖨️
                </span>
                <h2 className="text-sm font-semibold text-gray-900 dark:text-white/95">Live Preview</h2>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    selectedTemplateType === "BILL"
                      ? "bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300"
                      : "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
                  }`}
                >
                  {selectedTemplateType}
                </span>
                <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                  {settings.general.defaultPaperSize}
                </span>
                <span className="hidden text-[11px] text-gray-400 sm:inline dark:text-gray-500">
                  · Sample data
                </span>
              </div>
              <Button size="sm" variant="outline" onClick={printPreview}>
                🖨 Print Test
              </Button>
            </div>

            {/* Full-panel iframe */}
            <iframe
              title={`${selectedTemplateType} Preview`}
              srcDoc={templatePreviewHtml}
              sandbox="allow-scripts"
              className="w-full flex-1 border-0"
              style={{ height: "680px", display: "block" }}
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
                  receipt: { ...prev.receipt, paperSize: e.target.value as "58mm" | "80mm" },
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
          {saving ? "Saving..." : "Save Template Changes"}
        </Button>
      </div>
    </div>
  );
}
