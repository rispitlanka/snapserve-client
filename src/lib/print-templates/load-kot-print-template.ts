import { getAuthSession } from "@/lib/auth";
import { loadRegisterPrintCache } from "@/lib/print/register-print-cache";
import {
  loadLocalKotPrintTemplate,
  saveLocalKotPrintTemplate,
} from "./kot-template-storage";
import { fetchRestaurantTemplate } from "./restaurant-api";

export type LoadedKotPrintTemplate = {
  baseTemplate: string;
  templateSource:
    | "register-cache"
    | "local-storage"
    | "legacy-restaurant-html"
    | "none";
};

export const loadKotPrintTemplate = async (
  accessToken: string
): Promise<LoadedKotPrintTemplate> => {
  let baseTemplate = "";
  let templateSource: LoadedKotPrintTemplate["templateSource"] = "none";

  const restaurantId = getAuthSession()?.user.restaurantId?.trim();
  if (restaurantId) {
    const registerCache = loadRegisterPrintCache(restaurantId);
    const cachedKotHtml = registerCache?.kot.html.trim() ?? "";
    if (cachedKotHtml) {
      baseTemplate = cachedKotHtml;
      templateSource = "register-cache";
      saveLocalKotPrintTemplate(restaurantId, cachedKotHtml);
    }
  }

  if (!baseTemplate && restaurantId) {
    const localHtml = loadLocalKotPrintTemplate(restaurantId);
    if (localHtml) {
      baseTemplate = localHtml;
      templateSource = "local-storage";
    }
  }

  if (!baseTemplate) {
    try {
      const legacy = await fetchRestaurantTemplate(accessToken, "KOT");
      const rawHtml = legacy?.htmlContent?.trim() ?? "";
      if (rawHtml) {
        baseTemplate = rawHtml;
        templateSource = "legacy-restaurant-html";
        if (restaurantId) saveLocalKotPrintTemplate(restaurantId, rawHtml);
      }
    } catch {
      /* ignore */
    }
  }

  return { baseTemplate, templateSource };
};
