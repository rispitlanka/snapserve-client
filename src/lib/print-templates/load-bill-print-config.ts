import { DEFAULT_BILL_PRINT_SETTINGS, type BillPrintSettings } from "@/lib/print";
import { migrateLegacyRestaurantBillHtml } from "./bill-legacy-migration";
import {
  fetchBillPrintSettings,
  PrintSettingsApiError,
} from "./print-settings-api";
import { fetchRestaurantPrintTemplate } from "./restaurant-print-template-api";
import { fetchRestaurantTemplate } from "./restaurant-api";
import { loadLocalBillPrintSettings, saveLocalBillPrintSettings } from "./bill-print-storage";

export type LoadedBillPrintConfig = {
  baseTemplate: string;
  settings: BillPrintSettings;
  settingsSource: "api" | "local" | "legacy-html" | "default";
  templateSource: "print-template-api" | "legacy-restaurant-html" | "none";
};

export const loadBillPrintConfig = async (
  accessToken: string
): Promise<LoadedBillPrintConfig> => {
  let baseTemplate = "";
  let templateSource: LoadedBillPrintConfig["templateSource"] = "none";

  try {
    const fromPrintTemplateApi = await fetchRestaurantPrintTemplate(accessToken, "BILL");
    if (fromPrintTemplateApi?.trim()) {
      baseTemplate = fromPrintTemplateApi.trim();
      templateSource = "print-template-api";
    }
  } catch {
    /* fall through */
  }

  let settings: BillPrintSettings = { ...DEFAULT_BILL_PRINT_SETTINGS };
  let settingsSource: LoadedBillPrintConfig["settingsSource"] = "default";

  try {
    const fromApi = await fetchBillPrintSettings(accessToken);
    settings = fromApi;
    settingsSource = "api";
    saveLocalBillPrintSettings(settings);
  } catch (error) {
    const status = error instanceof PrintSettingsApiError ? error.status : 0;
    const local = loadLocalBillPrintSettings();
    if (local) {
      settings = local;
      settingsSource = "local";
    } else if (status !== 404 && status !== 405) {
      throw error;
    }
  }

  if (!baseTemplate) {
    try {
      const legacy = await fetchRestaurantTemplate(accessToken, "BILL");
      const rawHtml = legacy?.htmlContent?.trim() ?? "";
      if (rawHtml) {
        const migrated = migrateLegacyRestaurantBillHtml(rawHtml);
        baseTemplate = migrated.baseTemplate;
        templateSource = "legacy-restaurant-html";
        if (settingsSource === "default" || settingsSource === "local") {
          settings = { ...settings, ...migrated.settings };
          if (settingsSource === "default") settingsSource = "legacy-html";
        }
      }
    } catch {
      /* ignore */
    }
  }

  return {
    baseTemplate,
    settings,
    settingsSource,
    templateSource,
  };
};
