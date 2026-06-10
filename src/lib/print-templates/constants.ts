import type { GlobalTemplateType } from "./admin-api";

export const TEMPLATE_TYPE_OPTIONS: Array<{
  label: string;
  value: GlobalTemplateType;
}> = [
  { label: "KOT Template", value: "KOT" },
  { label: "BILL Template", value: "BILL" },
];

export const DEFAULT_TEMPLATE_TYPE: GlobalTemplateType = "KOT";

export const MAX_TEMPLATE_SIZE_BYTES = 100 * 1024;

export const SUCCESS_MESSAGE = "Global template updated successfully.";

export const EMPTY_PREVIEW_MESSAGE =
  "No template available for this type.";

export const GLOBAL_TEMPLATE_PREVIEW_NOTE =
  "Preview uses default print settings and sample order data. Restaurant admins customize BILL sections under Settings → Bill Print Settings.";

export const GLOBAL_TEMPLATE_EMPTY_HINT =
  "Add or paste Handlebars HTML in the editor, then save to publish this global template.";

/** Restaurant admin — `/settings/printing` when no BILL template can be loaded. */
export const RESTAURANT_EMPTY_BILL_TEMPLATE_MESSAGE =
  "No BILL template is available. Ask your platform administrator to upload a global BILL template (Super Admin → Print Config).";

/** Restaurant admin — `/settings/printing` when no KOT template can be loaded. */
export const RESTAURANT_EMPTY_KOT_TEMPLATE_MESSAGE =
  "No KOT template is available. Ask your platform administrator to upload a global KOT template (Super Admin → Print Config).";

export const RESTAURANT_LEGACY_IMPORT_HINT =
  "Your previous receipt customizations were imported from an older saved template. Review the settings below and click Save Print Settings to store them on the server.";

export const RESTAURANT_PRINT_LOCAL_ONLY_HINT =
  "Print settings are stored on this browser only. The server print-settings API was unavailable when you last saved.";

export const RESTAURANT_SETTINGS_SUCCESS_MESSAGE =
  "Print settings saved successfully.";

export const RESTAURANT_SETTINGS_LOCAL_MESSAGE =
  "Print settings saved on this device. They will sync when the server API is available.";
