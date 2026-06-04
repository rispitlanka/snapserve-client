import type { BillPrintSettings } from "@/lib/print";
import {
  putBillPrintSettings,
  PrintSettingsApiError,
} from "./print-settings-api";
import { saveLocalBillPrintSettings } from "./bill-print-storage";

export type SaveBillPrintConfigResult =
  | { mode: "settings-api" }
  | { mode: "settings-local"; message: string };

export const saveBillPrintConfig = async (
  accessToken: string,
  settings: BillPrintSettings
): Promise<SaveBillPrintConfigResult> => {
  saveLocalBillPrintSettings(settings);

  try {
    await putBillPrintSettings(accessToken, settings);
    return { mode: "settings-api" };
  } catch (error) {
    const status = error instanceof PrintSettingsApiError ? error.status : 0;
    if (status === 404 || status === 405) {
      return {
        mode: "settings-local",
        message:
          "Print settings API is not available yet. Settings were saved on this device only.",
      };
    }
    throw error;
  }
};
