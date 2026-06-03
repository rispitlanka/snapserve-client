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
