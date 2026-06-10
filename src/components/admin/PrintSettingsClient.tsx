"use client";

import AppLoader from "@/components/common/AppLoader";
import TextArea from "@/components/form/input/TextArea";
import Label from "@/components/form/Label";
import Button from "@/components/ui/button/Button";
import { Modal } from "@/components/ui/modal";
import { getAuthSession, getRestaurantDetails, ROLE_DASHBOARD_ROUTE, type RestaurantDetails } from "@/lib/auth";
import {
  PREVIEW_LOGO_URL,
  type BillPreviewStoreInfo,
} from "@/lib/print-templates/bill-preview-data";
import {
  BILL_LOGO_SIZE_MAX,
  BILL_LOGO_SIZE_MIN,
  DEFAULT_BILL_CONFIG,
  type BillPrintConfiguration,
} from "@/lib/print-templates/bill-config";
import { billSettingsEqual } from "@/lib/print-templates/bill-print-storage";
import { buildBillPreviewHtml } from "@/lib/print-templates/bill-preview";
import { buildKotPreviewHtml } from "@/lib/print-templates/kot-preview";
import {
  RESTAURANT_EMPTY_BILL_TEMPLATE_MESSAGE,
  RESTAURANT_EMPTY_KOT_TEMPLATE_MESSAGE,
  RESTAURANT_LEGACY_IMPORT_HINT,
  RESTAURANT_PRINT_LOCAL_ONLY_HINT,
  RESTAURANT_SETTINGS_LOCAL_MESSAGE,
  RESTAURANT_SETTINGS_SUCCESS_MESSAGE,
} from "@/lib/print-templates/constants";
import {
  loadBillPrintConfig,
  type LoadedBillPrintConfig,
} from "@/lib/print-templates/load-bill-print-config";
import { loadKotPrintTemplate } from "@/lib/print-templates/load-kot-print-template";
import { fetchKotPrintSettings } from "@/lib/print-templates/print-settings-api";
import { saveBillPrintConfig } from "@/lib/print-templates/save-bill-print-config";
import type { KotPrintSettings } from "@/lib/print";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";

const restaurantToPreviewStore = (
  restaurant: RestaurantDetails | null
): BillPreviewStoreInfo | undefined => {
  if (!restaurant) return undefined;
  return {
    displayName: restaurant.displayName?.trim() || undefined,
    addressLine1: restaurant.addressLine1?.trim() || undefined,
    addressLine2: restaurant.addressLine2?.trim() || undefined,
    city: restaurant.city?.trim() || undefined,
    mobileNumber: restaurant.mobileNumber?.trim() || undefined,
    email: restaurant.email?.trim() || undefined,
  };
};

const PanelSkeleton = () => (
  <div className="animate-pulse space-y-3" aria-hidden="true">
    <div className="h-64 rounded-2xl bg-gray-100 dark:bg-gray-800/80" />
  </div>
);

type PreviewTab = "bill" | "kot";

export default function PrintSettingsClient() {
  const router = useRouter();

  const [ready, setReady] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [baseTemplate, setBaseTemplate] = useState("");
  const [kotTemplate, setKotTemplate] = useState("");
  const [kotSettings, setKotSettings] = useState<KotPrintSettings>({});
  const [previewTab, setPreviewTab] = useState<PreviewTab>("bill");
  const [config, setConfig] = useState<BillPrintConfiguration>(DEFAULT_BILL_CONFIG);
  const [savedConfig, setSavedConfig] = useState<BillPrintConfiguration>(DEFAULT_BILL_CONFIG);
  const [loaded, setLoaded] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [confirmRefreshOpen, setConfirmRefreshOpen] = useState(false);
  const [logoUrl, setLogoUrl] = useState(PREVIEW_LOGO_URL);
  const [previewStore, setPreviewStore] = useState<BillPreviewStoreInfo | undefined>();
  const [loadMeta, setLoadMeta] = useState<Pick<
    LoadedBillPrintConfig,
    "settingsSource" | "templateSource"
  > | null>(null);
  const [settingsPersistedOnServer, setSettingsPersistedOnServer] = useState(true);

  const billPreviewHtml = useMemo(() => {
    if (!baseTemplate.trim()) return "";
    return buildBillPreviewHtml(baseTemplate, config, { logoUrl, store: previewStore });
  }, [baseTemplate, config, logoUrl, previewStore]);

  const kotPreviewHtml = useMemo(() => {
    if (!kotTemplate.trim()) return "";
    return buildKotPreviewHtml(kotTemplate, kotSettings);
  }, [kotTemplate, kotSettings]);

  const activePreviewHtml = previewTab === "bill" ? billPreviewHtml : kotPreviewHtml;

  const hasUnsavedChanges = !billSettingsEqual(config, savedConfig);

  const showEmptyBillPreview = loaded && !billPreviewHtml.trim();
  const showEmptyKotPreview = loaded && !kotPreviewHtml.trim();
  const showEmptyPreview =
    previewTab === "bill" ? showEmptyBillPreview : showEmptyKotPreview;

  const loadConfiguration = useCallback(async (options?: { force?: boolean }) => {
    const session = getAuthSession();
    if (!session) {
      toast.error("Session not found.");
      router.replace("/signin");
      return;
    }

    setIsLoading(true);
    try {
      const [loadedConfig, loadedKot, loadedKotSettings] = await Promise.all([
        loadBillPrintConfig(session.accessToken),
        loadKotPrintTemplate(session.accessToken),
        fetchKotPrintSettings(session.accessToken).catch(() => ({} as KotPrintSettings)),
      ]);
      setBaseTemplate(loadedConfig.baseTemplate);
      setKotTemplate(loadedKot.baseTemplate);
      setKotSettings(loadedKotSettings);
      setLoadMeta({
        settingsSource: loadedConfig.settingsSource,
        templateSource: loadedConfig.templateSource,
      });
      setSettingsPersistedOnServer(loadedConfig.settingsSource === "api");
      setLoaded(true);

      try {
        const restaurant = await getRestaurantDetails(session.accessToken);
        setPreviewStore(restaurantToPreviewStore(restaurant));
        if (restaurant?.logoUrl?.trim()) {
          setLogoUrl(restaurant.logoUrl.trim());
        } else {
          setLogoUrl(PREVIEW_LOGO_URL);
        }
      } catch {
        setPreviewStore(undefined);
        setLogoUrl(PREVIEW_LOGO_URL);
      }

      if (options?.force || !loaded) {
        setConfig(loadedConfig.settings);
        setSavedConfig(loadedConfig.settings);
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to load BILL print configuration."
      );
    } finally {
      setIsLoading(false);
    }
  }, [router, loaded]);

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
      await loadConfiguration({ force: true });
    };

    void init();
  }, [loadConfiguration, router]);

  const performSave = async () => {
    const session = getAuthSession();
    if (!session) {
      toast.error("Session not found.");
      return;
    }

    if (!baseTemplate.trim()) {
      toast.error("No BILL template is available. Ask your platform admin to configure the global template.");
      return;
    }

    setIsSaving(true);
    try {
      const result = await saveBillPrintConfig(session.accessToken, config);

      setSavedConfig({ ...config });
      setPreviewKey((k) => k + 1);

      if (result.mode === "settings-api") {
        setSettingsPersistedOnServer(true);
        setLoadMeta((prev) =>
          prev ? { ...prev, settingsSource: "api" } : { settingsSource: "api", templateSource: "none" }
        );
        toast.success(RESTAURANT_SETTINGS_SUCCESS_MESSAGE);
      } else {
        setSettingsPersistedOnServer(false);
        toast.success(result.message || RESTAURANT_SETTINGS_LOCAL_MESSAGE);
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to save print settings."
      );
    } finally {
      setIsSaving(false);
      setConfirmSaveOpen(false);
    }
  };

  const handleSaveClick = () => {
    if (!baseTemplate.trim()) {
      toast.error("No template available to configure.");
      return;
    }
    if (hasUnsavedChanges) {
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
    void loadConfiguration({ force: true });
  };

  const updateConfig = <K extends keyof BillPrintConfiguration>(
    key: K,
    value: BillPrintConfiguration[K]
  ) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  };

  if (!ready) {
    return <AppLoader message="Loading print configuration..." />;
  }

  const showLegacyImportHint =
    loadMeta?.settingsSource === "legacy-html" ||
    loadMeta?.templateSource === "legacy-restaurant-html";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Bill Print Settings
          </h1>
          <p className="max-w-2xl text-xs text-gray-500 dark:text-gray-500">
            Receipt logo comes from{" "}
            <Link
              href="/settings/restaurant-details"
              className="font-medium text-brand-600 underline-offset-2 hover:underline dark:text-brand-400"
            >
              Restaurant Details
            </Link>
            . Bill and KOT previews use sample order data.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleRefreshClick}
            disabled={isLoading || isSaving}
          >
            Refresh
          </Button>
          <Button
            type="button"
            onClick={handleSaveClick}
            disabled={isLoading || isSaving || !baseTemplate.trim()}
          >
            {isSaving ? "Saving…" : "Save Print Settings"}
          </Button>
        </div>
      </div>

      {showLegacyImportHint ? (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-100"
        >
          {RESTAURANT_LEGACY_IMPORT_HINT}
        </div>
      ) : null}

      {!settingsPersistedOnServer ? (
        <div
          role="status"
          className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/40 dark:text-sky-100"
        >
          {RESTAURANT_PRINT_LOCAL_ONLY_HINT}
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[2fr_3fr] lg:items-stretch">
        <div className="flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-white/3">
          <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
            {isLoading ? (
              <PanelSkeleton />
            ) : (
              <div className="space-y-4">
                <div>
                  <Label>Logo Size</Label>
                  <div className="mt-1 flex items-center gap-4">
                    <input
                      type="range"
                      min={BILL_LOGO_SIZE_MIN}
                      max={BILL_LOGO_SIZE_MAX}
                      value={config.logoSize}
                      onChange={(e) =>
                        updateConfig("logoSize", parseInt(e.target.value, 10))
                      }
                      className="w-full accent-brand-500"
                      aria-label="Logo size"
                      disabled={!config.showLogo}
                    />
                    <span className="min-w-14 text-right text-sm font-medium text-gray-700 dark:text-gray-300">
                      {config.logoSize}px
                    </span>
                  </div>
                </div>

                <div>
                  <Label>Bill Header Text</Label>
                  <TextArea
                    value={config.billHeaderText}
                    onChange={(value) => updateConfig("billHeaderText", value)}
                  />
                </div>

                <div>
                  <Label>Bill Footer Text</Label>
                  <TextArea
                    value={config.billFooterText}
                    onChange={(value) => updateConfig("billFooterText", value)}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      ["showLogo", "Show Logo", "{{#if showLogo}}"],
                      ["showStoreInfo", "Show Store Info", "{{#if showStoreInfo}}"],
                      ["showCustomerInfo", "Show Customer Info", "{{#if showCustomerInfo}}"],
                      ["showItemDetails", "Show Item Details", "{{#each items}}"],
                      ["showTaxBreakdown", "Show Tax Breakdown", "{{#if showTaxBreakdown}}"],
                      ["showTimestamp", "Show Timestamp", "{{#if showTimestamp}}"],
                      ["showCashierName", "Show Cashier Name", "{{#if showCashierName}}"],
                    ] as const
                  ).map(([key, label, variable]) => (
                    <label
                      key={key}
                      className="flex flex-col gap-0.5 text-sm text-gray-700 dark:text-gray-300"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={config[key]}
                          onChange={(e) => updateConfig(key, e.target.checked)}
                        />
                        {label}
                      </span>
                      <span className="pl-6 text-xs text-gray-500 dark:text-gray-500">
                        Handlebars: {variable}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex min-h-[min(640px,78vh)] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-sm dark:border-gray-800 dark:bg-white/3">
          <div className="flex items-center gap-1 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
            {(
              [
                ["bill", "Bill preview"],
                ["kot", "KOT preview"],
              ] as const
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                onClick={() => setPreviewTab(tab)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  previewTab === tab
                    ? "bg-brand-500 text-white"
                    : "text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-auto bg-[#f4f1ea] dark:bg-gray-950">
            <div className="flex min-h-[min(560px,72vh)] justify-center p-6">
              {isLoading ? (
                <div className="w-full max-w-[80mm]">
                  <PanelSkeleton />
                </div>
              ) : showEmptyPreview ? (
                <div className="flex min-h-[320px] w-full max-w-[80mm] flex-col items-center justify-center rounded-lg border border-dashed border-gray-300 bg-white/90 px-6 py-10 text-center shadow-sm dark:border-gray-700 dark:bg-gray-900/80">
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    {previewTab === "bill"
                      ? RESTAURANT_EMPTY_BILL_TEMPLATE_MESSAGE
                      : RESTAURANT_EMPTY_KOT_TEMPLATE_MESSAGE}
                  </p>
                </div>
              ) : (
                <div className="w-full max-w-[80mm] shrink-0 rounded-sm bg-white shadow-lg ring-1 ring-gray-200/80 dark:ring-gray-700">
                  <iframe
                    key={`${previewTab}-${previewKey}-${activePreviewHtml.length}`}
                    title={previewTab === "bill" ? "BILL live preview" : "KOT live preview"}
                    srcDoc={activePreviewHtml}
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
              onClick={() => setPreviewKey((k) => k + 1)}
            >
              Refresh preview
            </Button>
            {previewTab === "kot" ? (
              <span className="text-xs text-gray-500 dark:text-gray-500">
                KOT uses the global template; only BILL toggles are editable here.
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <Modal
        isOpen={confirmSaveOpen}
        onClose={() => setConfirmSaveOpen(false)}
        className="m-4 max-w-md p-5 sm:p-6"
      >
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Save print settings?
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            This saves your visibility toggles and header/footer text as JSON print
            settings. The global template HTML is not modified.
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
              {isSaving ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={confirmRefreshOpen}
        onClose={() => setConfirmRefreshOpen(false)}
        className="m-4 max-w-md p-5 sm:p-6"
      >
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Discard unsaved changes?
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Refreshing reloads the BILL template and print settings from the server.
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
                void loadConfiguration({ force: true });
              }}
            >
              Refresh
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
