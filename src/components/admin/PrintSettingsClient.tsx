"use client";

import AppLoader from "@/components/common/AppLoader";
import Label from "@/components/form/Label";
import Input from "@/components/form/input/InputField";
import TextArea from "@/components/form/input/TextArea";
import Button from "@/components/ui/button/Button";
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from "@/lib/auth";
import { DEFAULT_PRINT_SETTINGS, SAMPLE_RECEIPT_DATA } from "@/lib/printing/defaults";
import { getPrintSettings, updatePrintSettings } from "@/lib/printing/api";
import { generateReceiptHtml } from "@/lib/printing/receipt-generator";
import type { PrintTemplateType, RestaurantPrintSettings } from "@/lib/printing/types";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";

type TabId = "template" | "general" | "printers" | "routing";

const TABS: { id: TabId; name: string }[] = [
  { id: "template", name: "Bill & KOT Templates" },
  { id: "general", name: "General Printing" },
  { id: "printers", name: "Printers" },
  { id: "routing", name: "Kitchen Routing" },
];

export default function PrintSettingsClient() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>("template");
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
        const data = await getPrintSettings(session.accessToken, session.user.restaurantId);
        setSettings({
          ...DEFAULT_PRINT_SETTINGS,
          ...data,
          restaurantId: data.restaurantId || session.user.restaurantId || "",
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

  const kotPreviewHtml = useMemo(() => {
    const data = SAMPLE_RECEIPT_DATA;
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
      body { margin: 0; padding: 12px; background: #f4f4f5; font-family: "Courier New", monospace; font-size: 12px; }
      .kot { width: 300px; margin: 0 auto; background: #fff; border: 1px solid #ddd; padding: 12px; }
      .center { text-align: center; }
      .right { text-align: right; }
      .line { border-bottom: 1px dashed #111; margin: 8px 0; }
      .muted { color: #52525b; font-size: 11px; }
      table { width: 100%; border-collapse: collapse; }
      td, th { padding: 4px 0; }
      @media print {
        body { margin: 0; padding: 0; background: #fff; }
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
  }, [settings.kot]);

  const templatePreviewHtml = selectedTemplateType === "BILL" ? receiptPreviewHtml : kotPreviewHtml;

  const onSave = async () => {
    const session = getAuthSession();
    if (!session) {
      toast.error("Session not found.");
      return;
    }

    setSaving(true);
    try {
      const updated = await updatePrintSettings(session.accessToken, settings);
      setSettings(updated);
      toast.success("Print settings updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update print settings.");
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
    <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">Printing Configuration</h1>

      <div className="mt-6 flex flex-wrap gap-2">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-lg px-3 py-2 text-sm ${
              activeTab === tab.id
                ? "bg-brand-500 text-white"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300"
            }`}
          >
            {tab.name}
          </button>
        ))}
      </div>

      <div className="mt-6 space-y-5">
        {activeTab === "template" && (
          <section className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-4 rounded-lg border border-gray-200 p-4 dark:border-gray-700">
              <div>
                <Label>Template Type</Label>
                <select
                  value={selectedTemplateType}
                  onChange={(e) => setSelectedTemplateType(e.target.value as PrintTemplateType)}
                  className="h-11 w-full rounded-lg border border-gray-300 px-4 text-sm dark:border-gray-700 dark:bg-gray-900"
                >
                  <option value="BILL">BILL Template</option>
                  <option value="KOT">KOT Template</option>
                </select>
              </div>

              {selectedTemplateType === "BILL" ? (
                <div className="space-y-4">
                  <div>
                    <Label>Restaurant Logo URL</Label>
                    <Input
                      type="text"
                      value={settings.receipt.logoUrl ?? ""}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          receipt: { ...prev.receipt, logoUrl: e.target.value },
                        }))
                      }
                      placeholder="https://example.com/logo.png"
                    />
                    <div className="mt-2">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleLogoUpload(e.target.files?.[0] ?? null)}
                        className="block h-11 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-900"
                      />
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
                    <label className="flex items-center gap-2 text-sm">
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
                    <label className="flex items-center gap-2 text-sm">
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
                    <label className="flex items-center gap-2 text-sm">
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
                    <label className="flex items-center gap-2 text-sm">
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
                    <label className="flex items-center gap-2 text-sm">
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
                    <label className="flex items-center gap-2 text-sm">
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
                    <label className="flex items-center gap-2 text-sm">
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
                  <label className="flex items-center justify-between gap-3 text-sm">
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
                  <label className="flex items-center justify-between gap-3 text-sm">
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
                  <label className="flex items-center justify-between gap-3 text-sm">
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
                  <label className="flex items-center justify-between gap-3 text-sm">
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
                  <label className="flex items-center justify-between gap-3 text-sm">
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
                  <label className="flex items-center justify-between gap-3 text-sm">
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

            <div className="rounded-lg border border-gray-200 p-4 dark:border-gray-700">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-gray-800 dark:text-white/90">Live Preview</h2>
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
        )}

        {activeTab === "general" && (
          <section className="grid gap-4 md:grid-cols-2">
            <div>
              <Label>Default Paper Size</Label>
              <select
                value={settings.general.defaultPaperSize}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    general: { ...prev.general, defaultPaperSize: e.target.value as "58mm" | "80mm" },
                  }))
                }
                className="h-11 w-full rounded-lg border border-gray-300 px-4 text-sm dark:border-gray-700 dark:bg-gray-900"
              >
                <option value="58mm">58mm</option>
                <option value="80mm">80mm</option>
              </select>
            </div>
            <div>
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
              />
            </div>
          </section>
        )}

        {activeTab === "printers" && (
          <section className="rounded-lg border border-gray-200 p-4 dark:border-gray-700">
            <p className="text-sm text-gray-600 dark:text-gray-400">
              No printers configured yet. Add printer management UI in the next pass; data model and API support
              are ready in `src/lib/printing`.
            </p>
          </section>
        )}

        {activeTab === "routing" && (
          <section className="rounded-lg border border-gray-200 p-4 dark:border-gray-700">
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Category-based kitchen routing is scaffolded and ready for integration with menu categories and printer
              selection.
            </p>
          </section>
        )}

      </div>

      <div className="mt-6 flex justify-end">
        <Button size="sm" onClick={onSave} disabled={saving}>
          {saving ? "Saving..." : "Save Print Settings"}
        </Button>
      </div>
    </div>
  );
}
